"""Download ClinVar and UniProt data and build data/brca2.db.

Usage: python -m pipeline.build [--refresh]   (downloads ClinVar if missing; --refresh re-downloads)
"""
import hashlib
import json
import re
import sqlite3
import sys
import urllib.request
from datetime import date, datetime
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw" / "variant_summary.txt.gz"
DB = ROOT / "data" / "brca2.db"
CLINVAR_URL = "https://ftp.ncbi.nlm.nih.gov/pub/clinvar/tab_delimited/variant_summary.txt.gz"
UNIPROT_URL = "https://rest.uniprot.org/uniprotkb/P51587.json?fields=ft_repeat,ft_region,length"
TRANSCRIPT = "NM_000059.4"
# A few older ClinVar records are named on NM_000059.3 only (e.g. c.2808_2811del, VariationID 9322).
# Its coding sequence is the same 10,257 letters as NM_000059.4 except one letter at c.7397, so its c. numbers
# mean the same thing; its 5' UTR is longer, so UTR positions (c.-N, c.*N) do not carry over.
# Checked against NCBI's CDS FASTA for both versions; see README.
OLD_TRANSCRIPT = "NM_000059.3"
PROTEIN_LENGTH = 3418

COLUMNS = ["Type", "Name", "GeneSymbol", "ClinicalSignificance", "LastEvaluated",
           "RS# (dbSNP)", "Assembly", "ReviewStatus", "VariationID"]

NAME_RE = re.compile(r"^(?P<tx>NM_\d+\.\d+)\(BRCA2\):(?P<c>c\.[^ ]+)(?: \((?P<p>p\.[^)]+)\))?$")

STARS = {
    "practice guideline": 4,
    "reviewed by expert panel": 3,
    "criteria provided, multiple submitters, no conflicts": 2,
    "criteria provided, conflicting classifications": 1,
    "criteria provided, single submitter": 1,
}

GROUPS = {
    "pathogenic": "harmful",
    "likely pathogenic": "harmful",
    "pathogenic/likely pathogenic": "harmful",
    "uncertain significance": "uncertain",
    "uncertain significance/vus-high": "uncertain",
    "benign": "harmless",
    "likely benign": "harmless",
    "benign/likely benign": "harmless",
}


def parse_name(name: str) -> tuple[str | None, str | None]:
    """Return (c., p.) on NM_000059.4, or (None, None) for any other naming.

    NM_000059.3 names are read too where their numbering is the same (see OLD_TRANSCRIPT).
    Long frameshifts are shortened the way current ClinVar names write them: p.Ala938Profs -> p.Ala938fs.
    """
    m = NAME_RE.match(name)
    if not m:
        return None, None
    c, p = m["c"], m["p"]
    if m["tx"] == OLD_TRANSCRIPT:
        in_utr = re.search(r"(?<![\d?])[-*]\d", c)  # c.-764A>G, c.(?_-1)_67+?del, c.*100; not c.7977-3
        if in_utr or re.search(r"(?<!\d)7397(?!\d)", c):
            return None, None
    elif m["tx"] != TRANSCRIPT:
        return None, None
    if p:
        p = re.sub(r"^(p\.[A-Z][a-z]{2}\d+)[A-Z][a-z]{2}fs.*$", r"\1fs", p)
    return c, p


def classify_group(text: str) -> str:
    t = text.strip().lower()
    if t.startswith("conflicting"):
        return "conflicting"
    # ClinVar may append extra terms after ";" (e.g. "Pathogenic; risk factor").
    return GROUPS.get(t.split(";")[0].strip(), "other")


def consequence(c: str | None, p: str | None) -> str:
    if c and c.endswith("="):
        return "other"  # reference-equal record: no change at all
    if p:
        if "fs" in p:
            return "frameshift"
        if re.search(r"(Ter|\*)$", p) and "ext" not in p:
            return "nonsense"  # includes stops created by indels, e.g. p.Thr598_Ser599insTer
    if c:
        offsets = re.findall(r"\d([+-])(\d+)", c)
        if offsets:
            # A range with one end in an exon (or in a different intron) crosses an exon boundary.
            ends = re.match(r"c\.(\d+)([+-]\d+)?_(\d+)([+-]\d+)?", c)
            crosses = ends and (ends[1] != ends[3] or not (ends[2] and ends[4]))
            return "splice site" if crosses or any(int(n) <= 2 for _, n in offsets) else "intronic"
    if p:
        if p.endswith("="):
            return "synonymous"
        if re.fullmatch(r"p\.[A-Z][a-z]{2}\d+[A-Z][a-z]{2}", p) and not p.startswith("p.Ter"):
            return "missense"
        # Same number of amino acids swapped, e.g. p.Ala406_Gln407delinsThrGlu.
        m = re.fullmatch(r"p\.[A-Z][a-z]{2}(\d+)_[A-Z][a-z]{2}(\d+)delins((?:[A-Z][a-z]{2})+)", p)
        if m and int(m[2]) - int(m[1]) + 1 == len(m[3]) // 3:
            return "missense"
        if re.search(r"(del|ins|dup)", p):
            return "in-frame"
    return "other"


def protein_position(p: str | None) -> int | None:
    m = re.match(r"p\.(?:[A-Z][a-z]{2})?(\d+)", p or "")  # p.Ser1982fs, and repeats written p.3015KS[2]
    return int(m[1]) if m else None


def parse_date(s: str) -> str | None:
    try:
        return datetime.strptime(s, "%b %d, %Y").date().isoformat()
    except ValueError:
        return None


def load_variants(path: Path) -> tuple[pd.DataFrame, int]:
    """Read ClinVar, keep GRCh38 BRCA2. Return (variants, number of multi-gene rows dropped)."""
    rows = []
    for chunk in pd.read_csv(path, sep="\t", usecols=COLUMNS, dtype=str, chunksize=200_000):
        chunk = chunk[(chunk["Assembly"] == "GRCh38") & chunk["GeneSymbol"].str.contains(r"\bBRCA2\b", na=False)]
        rows.append(chunk)
    df = pd.concat(rows)
    # Large copy-number changes spanning many genes are listed as "subset of N genes: BRCA2:...".
    # Small variants can also name an overlapping region or neighbour (e.g. "BRCA2;LOC106721785"); keep those.
    large = df["GeneSymbol"].str.startswith("subset of")
    return df[~large], int(large.sum())


def transform(df: pd.DataFrame, download_date: str) -> pd.DataFrame:
    hgvs = df["Name"].map(parse_name)
    out = pd.DataFrame({
        "variation_id": df["VariationID"].astype(int),
        "name": df["Name"],
        "hgvs_c": hgvs.str[0],
        "hgvs_p": hgvs.str[1],
        "rsid": df["RS# (dbSNP)"].map(lambda r: f"rs{r}" if r not in ("-1", "-", None) else None),
        "type": df["Type"],
        "classification": df["ClinicalSignificance"],
        "group_name": df["ClinicalSignificance"].map(classify_group),
        "review_status": df["ReviewStatus"],
        "stars": df["ReviewStatus"].map(lambda s: STARS.get(s, 0)),
        "last_evaluated": df["LastEvaluated"].map(parse_date),
        "download_date": download_date,
    })
    out["consequence"] = [consequence(c, p) for c, p in zip(out["hgvs_c"], out["hgvs_p"], strict=True)]
    out["protein_position"] = out["hgvs_p"].map(protein_position).astype("Int64")
    if out["variation_id"].duplicated().any():
        raise ValueError("ClinVar lists a VariationID twice on GRCh38; check the input before building.")
    return out


def download(url: str, dest: Path) -> None:
    """Download from NCBI and check the file against the MD5 NCBI publishes next to it.

    Writes to a temporary file first, so an interrupted or corrupted download never replaces a good file.
    """
    with urllib.request.urlopen(url + ".md5", timeout=60) as r:
        expected = r.read().decode().split()[0]
    part = dest.with_name(dest.name + ".part")
    md5 = hashlib.md5(usedforsecurity=False)
    with urllib.request.urlopen(url, timeout=60) as r, open(part, "wb") as f:
        while chunk := r.read(1 << 20):
            md5.update(chunk)
            f.write(chunk)
    if md5.hexdigest() != expected:
        part.unlink()
        raise RuntimeError(f"Checksum mismatch for {url}: the download is corrupt, try again.")
    part.replace(dest)


def fetch_domains() -> list[dict]:
    """BRC repeats plus the PALB2-binding and TR2 regions, from UniProt P51587."""
    with urllib.request.urlopen(UNIPROT_URL, timeout=60) as r:
        data = json.load(r)
    if data["sequence"]["length"] != PROTEIN_LENGTH:
        raise RuntimeError(f"UniProt P51587 length is {data['sequence']['length']}, expected {PROTEIN_LENGTH}")
    keep = {"Interaction with PALB2", "TR2 region"}
    return [
        {
            "name": re.sub(r"^BRCA2 (\d)$", r"BRC repeat \1", f["description"]),  # UniProt "BRCA2 1" = BRC repeat 1
            "start": f["location"]["start"]["value"],
            "end": f["location"]["end"]["value"],
        }
        for f in data["features"]
        if f["type"] == "Repeat" or f["description"] in keep
    ]


def write_db(variants: pd.DataFrame, domains: list[dict], meta: dict, path: Path = DB) -> None:
    tmp = path.with_suffix(".tmp")
    tmp.unlink(missing_ok=True)
    con = sqlite3.connect(tmp)
    variants.to_sql("variants", con, index=False)
    pd.DataFrame(domains).to_sql("domains", con, index=False)
    pd.DataFrame([{"key": k, "value": str(v)} for k, v in meta.items()]).to_sql("meta", con, index=False)
    con.executescript("""
        CREATE UNIQUE INDEX ix_id ON variants(variation_id);
        CREATE INDEX ix_c ON variants(hgvs_c);
        CREATE INDEX ix_p ON variants(hgvs_p);
        CREATE INDEX ix_rs ON variants(rsid);
        CREATE INDEX ix_group ON variants(group_name, consequence);
    """)
    con.commit()
    con.close()
    tmp.replace(path)


def main() -> None:
    RAW.parent.mkdir(parents=True, exist_ok=True)
    if "--refresh" in sys.argv or not RAW.exists():
        print("Downloading ClinVar variant_summary (~450 MB)...")
        download(CLINVAR_URL, RAW)
    download_date = date.fromtimestamp(RAW.stat().st_mtime).isoformat()

    raw, dropped = load_variants(RAW)
    variants = transform(raw, download_date)
    domains = fetch_domains()
    write_db(variants, domains, {"download_date": download_date, "dropped_multigene": dropped,
                                 "total": len(variants)})

    print(f"Kept {len(variants)} BRCA2 variants (GRCh38).")
    print(f"Dropped {dropped} multi-gene deletions/duplications.")
    print(variants["group_name"].value_counts().to_string())


if __name__ == "__main__":
    main()
