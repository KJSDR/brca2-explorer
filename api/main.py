import json
import logging
import sqlite3
from contextlib import closing
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException, Path as PathParam, Query, Request
from fastapi.staticfiles import StaticFiles

from api.search import MAX_ID, parse_query, suggest_clauses

ROOT = Path(__file__).resolve().parent.parent
DB = ROOT / "data" / "brca2.db"
WEB = ROOT / "web" / "dist"
CANCERS = json.loads((Path(__file__).parent / "cancers.json").read_text())
PAGE_SIZE = 25
SUGGEST_LIMIT = 8
MAX_QUERY = 200  # far longer than any variant name
Group = Literal["harmful", "uncertain", "harmless", "conflicting", "other"]
Consequence = Literal["frameshift", "nonsense", "splice site", "missense", "synonymous", "in-frame", "intronic", "other"]
LIST_COLUMNS = "variation_id, name, hgvs_c, hgvs_p, consequence, classification, group_name, stars, protein_position"

SECURITY_HEADERS = {
    "Content-Security-Policy": (
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
        "connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
    ),
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
}
DOCS_PATHS = ("/docs", "/redoc", "/openapi.json")  # FastAPI's API docs load their UI from a CDN


class _StripQuery(logging.Filter):
    """Keep search terms out of access logs: log the path without its query string."""

    def filter(self, record):
        if isinstance(record.args, tuple) and len(record.args) >= 3:
            args = list(record.args)
            args[2] = str(args[2]).split("?")[0]
            record.args = tuple(args)
        return True


logging.getLogger("uvicorn.access").addFilter(_StripQuery())

app = FastAPI(title="BRCA2 Variant Explorer")


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    for name, value in SECURITY_HEADERS.items():
        if name == "Content-Security-Policy" and request.url.path.startswith(DOCS_PATHS):
            continue
        response.headers.setdefault(name, value)
    return response


def db():
    """Read-only connection, closed when the `with` block ends."""
    con = sqlite3.connect(f"file:{DB}?mode=ro", uri=True)
    con.row_factory = sqlite3.Row
    return closing(con)


@app.get("/api/variants")
def variants(
    q: str = Query("", max_length=MAX_QUERY),
    group: Group | None = None,
    consequence: Consequence | None = None,
    page: int = Query(1, ge=1, le=100_000),
):
    kind, where, params, note = parse_query(q) if q.strip() else ("all", "1", [], None)
    filters = [(col, val) for col, val in (("group_name", group), ("consequence", consequence)) if val]
    where = " AND ".join([f"({where})", *(f"{col} = ?" for col, _ in filters)])
    params = [*params, *(val for _, val in filters)]
    with db() as con:
        total = con.execute(f"SELECT COUNT(*) FROM variants WHERE {where}", params).fetchone()[0]
        rows = con.execute(
            f"SELECT {LIST_COLUMNS} FROM variants WHERE {where} "
            "ORDER BY protein_position IS NULL, protein_position, variation_id LIMIT ? OFFSET ?",
            [*params, PAGE_SIZE, (page - 1) * PAGE_SIZE],
        ).fetchall()
    return {"query_kind": kind, "note": note, "total": total, "page": page, "page_size": PAGE_SIZE,
            "results": [dict(r) for r in rows]}


@app.get("/api/suggest")
def suggest(q: str = Query("", max_length=MAX_QUERY)):
    """Autocomplete: up to 8 variants whose name starts with what was typed.

    Shortest (closest) match first, then best reviewed. When the input has several readings
    (a bare number can be an old BIC name or a c. name), take from each in turn.
    """
    with db() as con:
        readings = [
            con.execute(
                f"SELECT variation_id, name, hgvs_c, hgvs_p, group_name FROM variants WHERE {where} "
                f"ORDER BY length({order}), stars DESC, {order}, hgvs_c LIMIT ?", [*params, SUGGEST_LIMIT],
            ).fetchall()
            for order, where, params in suggest_clauses(q)
        ]
    out, seen = [], set()
    for i in range(SUGGEST_LIMIT):
        for rows in readings:
            if i < len(rows) and rows[i]["variation_id"] not in seen:
                seen.add(rows[i]["variation_id"])
                out.append(dict(rows[i]))
    return out[:SUGGEST_LIMIT]


@app.get("/api/variants/{variation_id}")
def variant(variation_id: int = PathParam(ge=1, le=MAX_ID)):
    with db() as con:
        row = con.execute("SELECT * FROM variants WHERE variation_id = ?", [variation_id]).fetchone()
        if row is None:
            raise HTTPException(404, "Not found")
        domains = [dict(d) for d in con.execute("SELECT * FROM domains ORDER BY start")]
    return {**dict(row), "domains": domains,
            "clinvar_url": f"https://www.ncbi.nlm.nih.gov/clinvar/variation/{variation_id}/"}


@app.get("/api/stats")
def stats():
    with db() as con:
        def rows(sql: str) -> list[dict]:
            return [dict(r) for r in con.execute(sql)]

        return {
            "counts": rows("SELECT group_name, consequence, COUNT(*) AS n FROM variants GROUP BY 1, 2"),
            "stars": rows("SELECT group_name, stars, COUNT(*) AS n FROM variants GROUP BY 1, 2"),
            "positions": rows(
                "SELECT (protein_position - 1) / 50 * 50 + 1 AS bin_start, group_name, COUNT(*) AS n "
                "FROM variants WHERE protein_position BETWEEN 1 AND 3418 GROUP BY 1, 2"
            ),
            "domains": rows("SELECT * FROM domains ORDER BY start"),
            "meta": {r["key"]: r["value"] for r in rows("SELECT key, value FROM meta")},
        }


@app.get("/api/cancers")
def cancers():
    return CANCERS


if WEB.exists():
    app.mount("/", StaticFiles(directory=WEB, html=True), name="web")
