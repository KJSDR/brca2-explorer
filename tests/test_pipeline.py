import sqlite3

import pytest

from pipeline.build import DB, classify_group, consequence, parse_name, protein_position


@pytest.mark.parametrize("c,p,expected", [
    ("c.5946del", "p.Ser1982fs", "frameshift"),
    ("c.9976A>T", "p.Lys3326Ter", "nonsense"),
    ("c.8487+1G>A", None, "splice site"),
    ("c.7436-2A>G", None, "splice site"),
    ("c.7436-16A>G", None, "intronic"),
    ("c.6035C>A", "p.Ser2012Tyr", "missense"),
    ("c.2766C>T", "p.Phe922=", "synonymous"),
    ("c.1796_1798del", "p.Ser599del", "in-frame"),
    ("c.-26G>A", None, "other"),
    ("c.10256A>G", "p.Ter3419Trp", "other"),
    ("c.1796_1800del", "p.Thr598_Ser599insTer", "nonsense"),
    ("c.10255dup", "p.Ter3419LeuextTer?", "other"),
    ("c.8948_8953+5del", None, "splice site"),
    ("c.67+1154_316+2261del", None, "splice site"),
    ("c.7397=", "p.Val2466=", "other"),
    ("c.1216_1219delinsACCG", "p.Ala406_Gln407delinsThrGlu", "missense"),
])
def test_consequence(c, p, expected):
    assert consequence(c, p) == expected


@pytest.mark.parametrize("text,group", [
    ("Pathogenic", "harmful"),
    ("Likely pathogenic", "harmful"),
    ("Pathogenic/Likely pathogenic", "harmful"),
    ("Pathogenic; risk factor", "harmful"),
    ("Uncertain significance", "uncertain"),
    ("Benign/Likely benign", "harmless"),
    ("Conflicting classifications of pathogenicity", "conflicting"),
    ("not provided", "other"),
    ("-", "other"),
])
def test_group(text, group):
    assert classify_group(text) == group


def test_parse_name():
    assert parse_name("NM_000059.4(BRCA2):c.5946del (p.Ser1982fs)") == ("c.5946del", "p.Ser1982fs")
    assert parse_name("NM_000059.4(BRCA2):c.8487+47C>A") == ("c.8487+47C>A", None)
    assert parse_name("NM_000007.1(BRCA2):c.100A>G (p.Thr34Ala)") == (None, None)  # other transcript
    # NM_000059.3 numbers the coding sequence like .4, except in the UTRs and at c.7397.
    assert parse_name("NM_000059.3(BRCA2):c.2808_2811del (p.Ala938Profs)") == ("c.2808_2811del", "p.Ala938fs")
    assert parse_name("NM_000059.3(BRCA2):c.7977-3_7977-1del3ins2") == ("c.7977-3_7977-1del3ins2", None)
    assert parse_name("NM_000059.3(BRCA2):c.-764A>G") == (None, None)
    assert parse_name("NM_000059.3(BRCA2):c.(?_-1)_67+?del") == (None, None)
    assert parse_name("NM_000059.3(BRCA2):c.7397C>T (p.Ala2466Val)") == (None, None)
    assert protein_position("p.Lys3326Ter") == 3326


@pytest.fixture(scope="module")
def db():
    if not DB.exists():
        pytest.skip("run `python -m pipeline.build` first")
    con = sqlite3.connect(DB)
    yield con
    con.close()


def row(db, hgvs_c):
    return db.execute(
        "SELECT consequence, group_name, classification FROM variants WHERE hgvs_c = ?", (hgvs_c,)
    ).fetchone()


def test_known_frameshift_is_harmful(db):
    assert row(db, "c.5946del")[:2] == ("frameshift", "harmful")


def test_benign_nonsense_stays_benign(db):
    # Guards against inferring harm from mutation type.
    assert row(db, "c.9976A>T") == ("nonsense", "harmless", "Benign")


def test_drops_large_multigene_changes_only(db):
    ids = {r[0] for r in db.execute("SELECT variation_id FROM variants")}
    # Small variants that ClinVar also tags with an overlapping region or neighbour gene are kept:
    assert {4919637, 873424} <= ids  # c.-40+12T>C (BRCA2;LOC…), pathogenic BRCA2/ZAR1L promoter deletion
    assert int(db.execute("SELECT value FROM meta WHERE key='dropped_multigene'").fetchone()[0]) > 0
    # The dropped ones span many genes; nothing kept covers more than 1 Mb of chromosome 13.
    import re
    for (name,) in db.execute("SELECT name FROM variants WHERE name LIKE '%chr13:%'"):
        start, end = map(int, re.search(r"chr13:(\d+)-(\d+)", name).groups())
        assert end - start < 1_000_000, name


def test_domains_within_protein(db):
    for _, start, end in db.execute("SELECT * FROM domains"):
        assert 1 <= start < end <= 3418


def test_consequence_agrees_with_clinvar_annotation(db):
    from pipeline.check_consequence import VCF, compare
    if not VCF.exists():
        pytest.skip("run `python -m pipeline.check_consequence` first")
    assert compare()["rate"] > 0.98


def test_download_rejects_a_corrupt_file(tmp_path, monkeypatch):
    import io
    from pipeline import build
    files = {"https://x/f.gz.md5": b"0123456789abcdef0123456789abcdef  f.gz", "https://x/f.gz": b"not what the md5 says"}
    monkeypatch.setattr(build.urllib.request, "urlopen", lambda url, timeout: io.BytesIO(files[url]))
    dest = tmp_path / "f.gz"
    dest.write_bytes(b"good old file")
    with pytest.raises(RuntimeError, match="Checksum mismatch"):
        build.download("https://x/f.gz", dest)
    assert dest.read_bytes() == b"good old file"  # the good file was not replaced
    assert not (tmp_path / "f.gz.part").exists()


def test_protein_position_of_repeat_notation():
    assert protein_position("p.3015KS[2]") == 3015
    assert protein_position("p.Ser1982fs") == 1982
    assert protein_position(None) is None
