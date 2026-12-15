"""Compare the consequence parsed from HGVS with ClinVar's own annotation (the VCF's MC field).

Usage: python -m pipeline.check_consequence   (needs data/brca2.db; downloads the VCF, ~200 MB, if missing)
"""
import gzip
import sqlite3
from collections import Counter

from pipeline.build import DB, ROOT, download

VCF = ROOT / "data" / "raw" / "clinvar.vcf.gz"
VCF_URL = "https://ftp.ncbi.nlm.nih.gov/pub/clinvar/vcf_GRCh38/clinvar.vcf.gz"

# Sequence Ontology terms -> our categories, most severe first (same order as pipeline.build.consequence).
SO_MAP = [
    ("frameshift_variant", "frameshift"),
    ("nonsense", "nonsense"),
    ("splice_donor_variant", "splice site"),
    ("splice_acceptor_variant", "splice site"),
    ("missense_variant", "missense"),
    ("synonymous_variant", "synonymous"),
    ("inframe_deletion", "in-frame"),
    ("inframe_insertion", "in-frame"),
    ("inframe_indel", "in-frame"),
    ("intron_variant", "intronic"),
]


def clinvar_consequence(mc: str) -> str:
    """MC looks like 'SO:0001583|missense_variant,SO:0001627|intron_variant'."""
    terms = {t.split("|")[-1] for t in mc.split(",")}
    return next((ours for so, ours in SO_MAP if so in terms), "other")


def read_vcf() -> dict[int, str]:
    out = {}
    with gzip.open(VCF, "rt") as f:
        for line in f:
            if not line.startswith("13\t"):
                continue
            cols = line.split("\t", 8)
            info = dict(kv.split("=", 1) for kv in cols[7].split(";") if "=" in kv)
            if info.get("GENEINFO") == "BRCA2:675" and "MC" in info:
                out[int(cols[2])] = clinvar_consequence(info["MC"])
    return out


def compare() -> dict:
    if not VCF.exists():
        download(VCF_URL, VCF)
    theirs = read_vcf()
    con = sqlite3.connect(DB)
    ours = dict(con.execute("SELECT variation_id, consequence FROM variants"))
    con.close()
    shared = ours.keys() & theirs.keys()
    pairs = Counter((ours[v], theirs[v]) for v in shared)
    agree = sum(n for (a, b), n in pairs.items() if a == b)
    return {"compared": len(shared), "agree": agree, "rate": agree / len(shared),
            "disagreements": [(a, b, n) for (a, b), n in pairs.most_common() if a != b]}


def main() -> None:
    r = compare()
    print(f"Compared {r['compared']} variants: {r['agree']} agree ({r['rate']:.1%}).")
    print("Disagreements (ours -> ClinVar):")
    for a, b, n in r["disagreements"]:
        print(f"  {n:5}  {a} -> {b}")


if __name__ == "__main__":
    main()
