"""Turn what a person types into SQL. Every value is a bound parameter; only fixed SQL text is assembled.

Two entry points:
- parse_query(q): full search, for /api/variants.
- suggest_clauses(q): prefix matches, for autocomplete (/api/suggest).
"""
import re

AA = {
    "A": "Ala", "R": "Arg", "N": "Asn", "D": "Asp", "C": "Cys", "E": "Glu", "Q": "Gln", "G": "Gly",
    "H": "His", "I": "Ile", "L": "Leu", "K": "Lys", "M": "Met", "F": "Phe", "P": "Pro", "S": "Ser",
    "T": "Thr", "W": "Trp", "Y": "Tyr", "V": "Val", "*": "Ter", "X": "Ter",
}
AA3 = {v.lower() for v in AA.values()}
# BIC legacy numbering counts from the start of the mRNA: legacy = c. position + 228 (6174delT is c.5946del).
LEGACY_OFFSET = 228
MAX_ID = 2**31 - 1  # far above any ClinVar VariationID; larger numbers would overflow SQLite
GENOMIC_NOTE = ("Genomic positions (g. or chr13:…) are not supported. "
                "Try the c. name (for example c.5946del) from the same report.")

Where = tuple[str, list]  # (sql, params)
Parsed = tuple[str, str, list, str | None]  # (kind, sql, params, note)


# --- Cleaning what people paste ---------------------------------------------------------------

def clean(q: str) -> str:
    """Strip what people paste from reports: transcript/gene prefixes, quotes, p.(…), spaces.

    "NM_000059.4(BRCA2):c.5946del (p.Ser1982fs)" -> "c.5946del"
    "BRCA2 c.5946delT" -> "c.5946delT";  "p.(Lys3326*)" -> "p.Lys3326*";  "6174 del T" -> "6174delT"
    """
    q = q.strip().strip("\"'")
    q = re.sub(r"^NM_000059(\.\d+)?", "", q, flags=re.I)
    q = re.sub(r"^\(?BRCA2\)?[\s:]*", "", q, flags=re.I).lstrip(":").strip()
    # Glue split names back together.
    q = re.sub(r"(?<=\d)\s+(?=(del|dup|ins|inv|[ACGT]\s*>))", "", q, flags=re.I)
    q = re.sub(r"(?i)(del|dup|ins)\s+(?=[ACGTN]+\b)", r"\1", q)
    q = re.sub(r"\s*>\s*", ">", q)
    # From a pasted name holding both a c. and a p. part, keep the c. part: it is the more precise one.
    m = re.search(r"(?<![A-Za-z])c\.[^\s()]+", q, re.I) or re.search(r"(?<![A-Za-z])p\.\(?[^\s)]+\)?", q, re.I)
    if m:
        q = m[0]
    q = re.sub(r"\s+", "", q)
    if q[:3].lower() == "p.(":
        q = "p." + q[3:].rstrip(")")
    return q


def normalize_c(body: str) -> str:
    """ClinVar style for the part after "c.": '5946DELT' -> '5946del', '1932aag[1]' -> '1932AAG[1]'.

    Bases are upper case, operations lower case, and deleted or duplicated bases are dropped.
    Works on half-typed input too: '5946D' -> '5946d', a prefix of '5946del'.
    """
    body = re.sub(r"[acgtn]+(?=>|\[)|(?<=>)[acgtn]+|(?<=ins|del|dup)[acgtn]+", lambda m: m[0].upper(), body.lower())
    return re.sub(r"(del|dup)[ACGTN]+$", r"\1", body)


def to_three_letter(p: str) -> str | None:
    """S1982fs -> Ser1982fs, K3326* -> Lys3326Ter, Ser1982Argfs*22 -> Ser1982fs. None if not a protein change."""
    m = re.fullmatch(r"([A-Za-z]{3}|[A-Za-z*])(\d+)(.*)", p)
    if not m:
        return None
    ref, pos, rest = m.groups()
    if len(ref) == 1:
        if ref.upper() not in AA:
            return None
        ref = AA[ref.upper()]
    elif ref.lower() not in AA3:
        return None  # e.g. "chr13"
    # Reports write frameshifts in full (p.Ser1982Argfs*22); ClinVar names shorten them to p.Ser1982fs.
    rest = re.sub(r"^([A-Za-z]{3}|[A-Za-z])?fs.*", "fs", rest, flags=re.I)
    if len(rest) == 1:
        rest = AA.get(rest.upper(), rest)
    elif rest.lower() in AA3:
        rest = rest.capitalize()
    return f"{ref.capitalize()}{pos}{rest}"


def protein_prefix(p: str) -> str | None:
    """Half-typed protein change -> three-letter prefix: S19 -> p.Ser19, Lys3326T -> p.Lys3326T."""
    m = re.fullmatch(r"([A-Za-z]{1,3})(\d*)(\S*)", p)
    if not m or (not m[2] and m[3]):
        return None
    ref, pos, rest = m.groups()
    one_letter = len(ref) == 1
    if pos and one_letter:
        ref = AA.get(ref.upper(), ref)
    elif pos and len(ref) == 2:
        return None  # not an amino acid code
    if rest.lower().startswith("fs"):
        rest = "fs"
    elif rest in ("*", "X", "x"):
        rest = "Ter"
    elif len(rest) == 1 and one_letter and rest.lower() != "f":  # K3326T = Thr; in Lys3326T, T may start Ter or Thr
        rest = AA.get(rest.upper(), rest)
    elif re.fullmatch(r"[a-z]{1,3}", rest, re.I):
        rest = rest.capitalize()
    return f"p.{ref.capitalize()}{pos}{rest}"


def deletion(start: int, size: int) -> str:
    """HGVS name of a deletion: c.5946del for 1 letter, c.771_775del for 5."""
    return f"c.{start}del" if size == 1 else f"c.{start}_{start + size - 1}del"


def deleted_size(change: str) -> int | None:
    """'delT' -> 1, 'delTTTC' -> 4, 'del5' -> 5; None when the size isn't given ('del', 'dupA', 'A>T')."""
    m = re.fullmatch(r"del(?:([ACGTN]+)|(\d+))", change, re.I)
    if not m:
        return None
    return len(m[1]) if m[1] else int(m[2])


# --- SQL fragments ----------------------------------------------------------------------------

def _starts_with(column: str, prefix: str) -> Where:
    """Index-friendly prefix match."""
    return f"{column} >= ? AND {column} < ?", [prefix, prefix + "￿"]


def _c_name(name: str) -> Where:
    """The name itself or longer forms of it, but not other positions: c.594 must not match c.5946."""
    sql, params = _starts_with("hgvs_c", name)
    return f"{sql} AND substr(hgvs_c, ?, 1) NOT GLOB '[0-9]'", [*params, len(name) + 1]


def _one_of(names: list[str]) -> Where:
    return f"hgvs_c IN ({','.join('?' * len(names))})", list(names)


def _any(*parts: Where) -> Where:
    return " OR ".join(f"({sql})" for sql, _ in parts), [p for _, params in parts for p in params]


def _nothing(note: str | None = None) -> Parsed:
    return "none", "0", [], note


# --- Search -----------------------------------------------------------------------------------

def _bare_number(n: int, change: str, typed: str) -> Parsed:
    """'6174delT' is either an old BIC name or a c. name missing its "c.". Search both, and say so."""
    legacy = n - LEGACY_OFFSET
    positions = [n, legacy] if legacy > 0 else [n]
    size = deleted_size(change)
    if size or re.fullmatch(r"[ACGT]>[ACGT]", change, re.I):
        # Fully specified (delT = 1 letter, del5 = 5, A>T), so each reading names one exact variant.
        names = [deletion(p, size) if size else f"c.{p}{change.upper()}" for p in positions]
        where = _one_of(names)
    else:
        # No size given ("6174del", "6174insA"): any such change starting at that position.
        op = normalize_c(change)
        names = [f"c.{p}{op}…" for p in positions]
        where = _any(*((f"{sql} AND instr(hgvs_c, ?) > 0", [*params, op])
                       for sql, params in (_c_name(f"c.{p}") for p in positions)))
    if len(positions) == 1:
        return "hgvs_c", *where, None
    note = (f'"{typed}" could be the old BIC name (= {names[1]}) or {names[0]} without the "c.". '
            "Showing matches for both.")
    return "legacy", *where, note


def parse_query(q: str) -> Parsed:
    """Work out what kind of name was typed and how to find it."""
    q = clean(q)
    if re.fullmatch(r"\d+", q):
        return ("variation_id", "variation_id = ?", [int(q)], None) if int(q) <= MAX_ID else _nothing()
    if re.fullmatch(r"rs\d+", q, re.I):
        return "rsid", "rsid = ?", [q.lower()], None
    if re.match(r"(g\.|chr|NC_)", q, re.I) or ":g." in q.lower():
        return _nothing(GENOMIC_NOTE)
    if q[:2].lower() == "c.":
        body = q[2:]
        if m := re.fullmatch(r"(\d+)del([ACGTN]{2,})", body, re.I):  # c.5946delTT names 2 letters
            return "hgvs_c", *_one_of([deletion(int(m[1]), len(m[2]))]), None
        return ("hgvs_c", *_c_name("c." + normalize_c(body)), None) if body else _nothing()
    if m := re.fullmatch(r"(\d+)((?:del|ins|dup)[ACGTN0-9]*|[ACGT]>[ACGT])", q, re.I):
        return _bare_number(int(m[1]), m[2], q)
    if p := to_three_letter(q[2:] if q[:2].lower() == "p." else q):
        return "hgvs_p", "hgvs_p = ?", ["p." + p], None
    return _nothing()


def suggest_clauses(q: str) -> list[tuple[str, str, list]]:
    """Prefix matches for autocomplete, as (order_column, sql, params), one per possible reading."""
    q = clean(q)
    if len(q) < 2:
        return []
    if q[:2].lower() == "c.":
        return [("hgvs_c", *_starts_with("hgvs_c", "c." + normalize_c(q[2:])))]
    if re.fullmatch(r"rs\d*", q, re.I):
        return [("rsid", *_starts_with("rsid", q.lower()))]
    if m := re.fullmatch(r"(\d+)(\S*)", q):
        n, rest = int(m[1]), normalize_c(m[2])
        out = [("variation_id", "variation_id = ?", [n])] if n <= MAX_ID else []
        if len(m[1]) >= 3 and n > LEGACY_OFFSET:  # old BIC name: 6174 -> c.5946…
            out.append(("hgvs_c", *_starts_with("hgvs_c", f"c.{n - LEGACY_OFFSET}{rest}")))
        out.append(("hgvs_c", *_starts_with("hgvs_c", f"c.{n}{rest}")))  # c. name typed without "c."
        return out
    bare = q[2:] if q[:2].lower() == "p." else q
    full = to_three_letter(bare)
    prefix = "p." + full if full and full.endswith("fs") else protein_prefix(bare)  # p.Ser1982Argfs*22 -> p.Ser1982fs
    return [("hgvs_p", *_starts_with("hgvs_p", prefix))] if prefix else []
