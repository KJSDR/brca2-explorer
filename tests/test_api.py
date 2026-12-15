import pytest
from fastapi.testclient import TestClient

from api.main import DB, app
from api.search import to_three_letter

pytestmark = pytest.mark.skipif(not DB.exists(), reason="run `python -m pipeline.build` first")
client = TestClient(app)


def ids(q, **params):
    r = client.get("/api/variants", params={"q": q, **params})
    assert r.status_code == 200
    return {v["variation_id"] for v in r.json()["results"]}


@pytest.mark.parametrize("q", [
    "c.5946del", "c.5946delT", "p.Ser1982fs", "Ser1982fs", "S1982fs", "p.S1982fs*22",
    "6174delT", "rs80359550", "9325",
])
def test_search_finds_6174delT(q):
    assert 9325 in ids(q)


@pytest.mark.parametrize("q", ["c.9976A>T", "p.Lys3326Ter", "K3326*", "K3326X", "10204A>T", "rs11571833"])
def test_search_finds_K3326X(q):
    assert 38266 in ids(q)


def test_prefix_does_not_match_longer_positions():
    r = client.get("/api/variants", params={"q": "c.594"}).json()
    assert all(not v["hgvs_c"].startswith("c.5946") for v in r["results"])


def test_not_found_and_injection_are_empty():
    assert ids("not a variant") == set()
    assert ids("c.1'; DROP TABLE variants;--") == set()


def test_filters_and_pagination():
    r = client.get("/api/variants", params={"group": "harmful", "consequence": "frameshift"}).json()
    assert r["total"] > 25 and len(r["results"]) == 25
    assert {v["group_name"] for v in r["results"]} == {"harmful"}
    page2 = client.get("/api/variants", params={"group": "harmful", "consequence": "frameshift", "page": 2}).json()
    assert not {v["variation_id"] for v in r["results"]} & {v["variation_id"] for v in page2["results"]}
    assert client.get("/api/variants", params={"group": "bad"}).status_code == 422


def test_detail():
    v = client.get("/api/variants/38266").json()
    assert v["classification"] == "Benign" and v["consequence"] == "nonsense" and v["stars"] == 3
    assert v["clinvar_url"].endswith("/variation/38266/")
    assert client.get("/api/variants/999999999").status_code == 404


def test_stats_and_cancers():
    s = client.get("/api/stats").json()
    assert sum(c["n"] for c in s["counts"]) == int(s["meta"]["total"])
    c = client.get("/api/cancers").json()
    # Every number needs a source.
    for section in ("absolute_risk", "relative_risk", "other_estimates"):
        assert c[section]["source_url"].startswith("https://")
    assert all(n["source_url"].startswith("https://") for n in c["notes"])


def test_three_letter():
    assert to_three_letter("K3326*") == "Lys3326Ter"
    assert to_three_letter("S2012Y") == "Ser2012Tyr"
    assert to_three_letter("Ser1982fsTer22") == "Ser1982fs"


def suggest(q):
    r = client.get("/api/suggest", params={"q": q})
    assert r.status_code == 200
    return r.json()


@pytest.mark.parametrize("q,expected", [
    ("c.5946", 9325), ("c.5946delT", 9325), ("6174", 9325), ("6174delT", 9325),
    ("rs8035955", 9325), ("9325", 9325), ("K3326", 38266), ("Lys3326T", 38266), ("p.K3326*", 38266),
])
def test_suggest_finds(q, expected):
    assert expected in {s["variation_id"] for s in suggest(q)}


def test_suggest_is_prefix_and_limited():
    results = suggest("S1982")
    assert 0 < len(results) <= 8
    assert all(s["hgvs_p"].startswith("p.Ser1982") for s in results)
    assert all(s["hgvs_c"].startswith("c.594") for s in suggest("c.594"))


def test_suggest_ignores_short_and_junk():
    assert suggest("c") == []
    assert suggest("hello world") == []
    assert suggest("c.1'; DROP TABLE variants;--") == []


def test_suggest_puts_closest_match_first():
    assert suggest("6174")[0]["hgvs_c"] == "c.5946del"  # the famous 6174delT


@pytest.mark.parametrize("q", [
    "C.5946DELT", "BRCA2 c.5946delT", "NM_000059.4:c.5946del", "NM_000059.4(BRCA2):c.5946del (p.Ser1982fs)",
    '"c.5946delT"', "c.5946 delT", "c.5946 del T", "6174 del T",
    "p.Ser1982Argfs*22", "p.(Ser1982Argfs*22)", "S1982Rfs*22", "p.Ser1982ArgfsTer22",
])
def test_search_accepts_report_formats(q):
    assert 9325 in ids(q)


@pytest.mark.parametrize("q", ["p.(Lys3326*)", "p.lys3326ter", "BRCA2:c.9976A>T", "c.9976 A>T"])
def test_search_accepts_report_formats_benign(q):
    assert 38266 in ids(q)


def test_ambiguous_number_shows_both_readings():
    r = client.get("/api/variants", params={"q": "5946delT"}).json()
    found = {v["hgvs_c"] for v in r["results"]}
    assert {"c.5946del", "c.5718del"} <= found  # c. name without "c.", and old BIC name
    assert "Showing matches for both" in r["note"]


def test_genomic_positions_explain_themselves():
    r = client.get("/api/variants", params={"q": "NC_000013.11:g.32340301del"}).json()
    assert r["total"] == 0 and "not supported" in r["note"]
    assert client.get("/api/variants", params={"q": "chr13:32340301"}).json()["query_kind"] == "none"


@pytest.mark.parametrize("q", ["C.5946", "NM_000059.4:c.5946", "BRCA2 c.5946d", "c.5946 de", "p.Ser1982Argfs*22"])
def test_suggest_accepts_report_formats(q):
    assert 9325 in {s["variation_id"] for s in suggest(q)}


def test_legacy_deletion_size_picks_the_exact_variant():
    found = {v["hgvs_c"] for v in client.get("/api/variants", params={"q": "6174delT"}).json()["results"]}
    assert found == {"c.5946del", "c.6174del"}  # not c.5946_5949del or c.5946_5950del
    assert "c.771_775del" in {v["hgvs_c"] for v in client.get("/api/variants", params={"q": "999del5"}).json()["results"]}


def test_exact_names_when_size_or_change_is_known():
    from api.search import parse_query
    assert parse_query("c.5946delTT")[2] == ["c.5946_5947del"]  # 2 letters, not the 1-letter c.5946del
    r = client.get("/api/variants", params={"q": "10204A>T"}).json()
    assert {v["hgvs_c"] for v in r["results"]} <= {"c.9976A>T", "c.10204A>T"} and 38266 in {v["variation_id"] for v in r["results"]}


def test_oversized_numbers_are_not_server_errors():
    big = "99999999999999999999"
    assert client.get("/api/variants", params={"q": big}).json()["total"] == 0
    assert client.get("/api/suggest", params={"q": big}).status_code == 200
    assert client.get(f"/api/variants/{big}").status_code in (404, 422)
    assert client.get("/api/variants", params={"page": big}).status_code == 422


def test_security_headers_and_query_cap():
    r = client.get("/api/stats")
    assert "frame-ancestors 'none'" in r.headers["content-security-policy"]
    assert r.headers["x-content-type-options"] == "nosniff"
    assert "content-security-policy" not in client.get("/docs").headers  # its UI loads from a CDN
    assert client.get("/api/variants", params={"q": "c." + "1" * 300}).status_code == 422
    assert client.get("/api/suggest", params={"q": "c." + "1" * 300}).status_code == 422


def test_filters_do_not_leak_between_requests():
    # "No match" results must not share state: a filtered request can't affect the next one.
    client.get("/api/variants", params={"q": "zzz", "group": "harmful"})
    assert client.get("/api/variants", params={"q": "zzz"}).json()["total"] == 0
    assert client.get("/api/variants", params={"q": "rs80359550"}).json()["total"] == 1


def test_access_log_drops_query_string():
    import logging
    from api.main import _StripQuery
    # The tuple uvicorn's access logger passes: client, method, path with query, HTTP version, status.
    record = logging.LogRecord("uvicorn.access", logging.INFO, "", 0, '%s - "%s %s HTTP/%s" %d',
                               ("1.2.3.4:5", "GET", "/api/variants?q=c.5946del", "1.1", 200), None)
    _StripQuery().filter(record)
    assert "5946" not in record.getMessage()
    assert "/api/variants" in record.getMessage()


def test_variants_without_a_c_name_still_have_a_readable_name():
    rows = client.get("/api/variants", params={"group": "harmful", "page": 1}).json()["results"]
    assert all(r["name"] for r in rows)
    v = client.get("/api/suggest", params={"q": "9322"}).json()
    assert v and v[0]["name"]


def test_finds_variants_named_on_the_older_transcript():
    # c.2808_2811del is in ClinVar only as NM_000059.3(BRCA2):c.2808_2811del: harmful, expert panel.
    for q in ("c.2808_2811del", "c.2808_2811delACAA", "p.Ala938fs", "A938fs", "p.Ala938Profs*21"):
        ids = [r["variation_id"] for r in client.get("/api/variants", params={"q": q}).json()["results"]]
        # The c. name is one variant; the protein change is shared by several DNA changes.
        assert ids == [9322] if q.startswith("c.") else 9322 in ids, q
    v = client.get("/api/variants/9322").json()
    assert v["group_name"] == "harmful" and v["consequence"] == "frameshift" and v["protein_position"] == 938
    assert v["name"].startswith("NM_000059.3")  # the original name stays visible
