# BRCA2 Variant Explorer

Look up any BRCA2 variant in ClinVar, see how it is classified, how strong the evidence is and where it sits
on the protein. Then see which cancers harmful BRCA2 variants, as a group, are linked to.

**Educational only. Not a medical tool.**

![Variant page](docs/variant.png)

## What it does

- **Search** by c. notation (`c.5946del`), protein change in one- or three-letter code (`p.Ser1982fs`,
  `S1982fs`, `K3326*`), old BIC names (`6174delT`), rsID or ClinVar VariationID.
  Text pasted from a test report works too (`NM_000059.4(BRCA2):c.5946delT`, `p.(Ser1982Argfs*22)`).
  A bare number like `5946delT` could be an old BIC name or a c. name missing its "c.", so both readings are
  shown with a note instead of silently picking one.
  Suggestions appear as you type (`c.594`, `S1982`, `6174`), closest and best-reviewed matches first.
- **Variant page**: ClinVar classification, review stars, consequence, and position on a protein map built
  from UniProt.
- **Explore**: all 21,866 BRCA2 variants by classification, evidence level and consequence, plus where
  harmful variants fall along the protein.
- **Cancers**: risk by age 80 and relative risk, with every number linked to its source, and a table
  showing how estimates differ between sources.

| Explore | Cancers |
|---|---|
| ![Explore](docs/explore.png) | ![Cancers](docs/cancers.png) |

## Decisions and caveats

**Classification always comes from ClinVar, never from the mutation type.** The test case is
c.9976A>T (p.Lys3326Ter). It's a nonsense variant, the kind of change usually assumed to break a protein, but
an expert panel classifies it as benign. It's near the very end of the protein (position 3,326 of 3,418).
A tool that guessed harm from the type would get it wrong, and a test guards against that.

**"Conflicting" stays its own group.** 5,758 variants (26%) have submitters who disagree. Folding them into
harmful or harmless would hide that disagreement, so they are counted and shown separately.

**Consequence parsing is checked against ClinVar's own annotation.** The pipeline works out frameshift,
missense, splice site and so on from the HGVS name. `pipeline/check_consequence.py` compares the result
with the molecular consequence field in ClinVar's VCF. They agree on **99.4% of 21,547 variants**.
The first run scored 97.9% and found three real bugs:

- stops created by insertions or deletions (`p.Thr598_Ser599insTer`) were called in-frame;
- deletions crossing an exon-intron boundary (`c.8948_8953+5del`) were called intronic;
- "no change" records (`c.7397=`) were called synonymous.

The remaining 140 disagreements are mostly definitional. Example: a 1-base duplication that creates
an immediate stop (`c.4350dup`, `p.Asp1451Ter`) is nonsense by its protein change but a frameshift by its DNA
length. ClinVar itself labels such cases both ways.

**Legacy names.** Many people know variants by their old BIC names, such as 6174delT. BIC numbering counts from
the start of the mRNA, 228 bases before the c. numbering starts, so 6174delT is c.5946del.

**What was dropped.** Only GRCh38 records are kept. 27 large copy-number changes that each span dozens to
thousands of genes ("subset of N genes" in ClinVar) were dropped, because they aren't BRCA2 variants as such.
Small variants that ClinVar also tags with an overlapping region or a neighbouring gene are kept, such as a
pathogenic deletion covering the start of BRCA2 and its neighbour ZAR1L. The count is reported on the About page.
**Older transcript names.** 36 records are named only on the previous transcript, NM_000059.3, including
c.2808_2811del, a well-known harmful variant reviewed by an expert panel. Searching for it first returned "not
found". NCBI's coding sequences for the two versions are the same length, with only one differing letter (c.7397),
so their c. numbers mean the same thing. These names are now read as NM_000059.4, except in the untranslated start
region (which differs in length) and at c.7397. The remaining 165 records, named in genomic coordinates or in
untranslated regions, keep their classification and are shown under ClinVar's own name, with no c./p. fields
guessed.

**Cancer risks apply to the group, never to one variant.** Absolute risks (BC Cancer, to age 80) and
relative risks (Li et al., JCO 2022) are in separate charts because they measure different things.
Estimates from the US National Cancer Institute use other time frames, so they go in a table instead of the
chart. Every number is in `api/cancers.json` with its source URL.

**Privacy.** Search terms are kept in the URL fragment, which browsers never send to the server. The
query string is also stripped from access logs. Responses carry a strict Content Security Policy and the
usual security headers, and the pipeline checks each ClinVar download against NCBI's published MD5.

## How it works

```
ClinVar variant_summary.txt.gz ─┐
UniProt P51587 (regions)  ──────┼─> pipeline/build.py ─> data/brca2.db (SQLite) ─> api/ (FastAPI) ─> web/ (React)
ClinVar VCF (MC field)  ────────┴─> pipeline/check_consequence.py (validation)
```

- **Pipeline**: Python 3.12 and pandas. Filters ClinVar to GRCh38 BRCA2, parses HGVS on NM_000059.4,
  groups classifications, maps review status to stars, and writes an indexed SQLite file.
- **API**: FastAPI with five endpoints (`/api/variants`, `/api/variants/{id}`, `/api/suggest`, `/api/stats`,
  `/api/cancers`). Read-only, parameterized SQL, paginated.
- **Frontend**: React, TypeScript, Vite, Tailwind and Recharts, plus a custom SVG protein map and risk plots.
- **Tests**: 97 pytest tests, covering the parser, grouping, search formats, SQL injection, pagination, autocomplete, the
  two known test variants and agreement with ClinVar's annotation.

## Run locally

Requires Python 3.12 and Node 20+.

```sh
python3.12 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
.venv/bin/python -m pipeline.build              # downloads ~450 MB once; --refresh re-downloads
.venv/bin/python -m pipeline.check_consequence  # optional: downloads the ~200 MB VCF and compares
.venv/bin/pytest
cd web && npm install && npm run build && cd ..
.venv/bin/uvicorn api.main:app --reload         # http://localhost:8000
```

For frontend work, run `npm run dev` in `web/` alongside uvicorn (Vite proxies `/api`).

## Deploy

`render.yaml` defines one Render web service. The build step downloads ClinVar and builds the database, so
redeploying refreshes the data.

## Sources

- [ClinVar](https://www.ncbi.nlm.nih.gov/clinvar/) (NCBI): variant classifications
- [UniProt P51587](https://www.uniprot.org/uniprotkb/P51587): protein length and regions
  ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/))
- [BC Cancer, BRCA2 Cancer Risks and Management](https://www.bccancer.bc.ca/coping-and-support-site/Documents/Hereditary%20Cancer%20Program/BRCA2.pdf) (March 2026)
- [Li et al., J Clin Oncol 2022;40(14):1529-1541](https://pubmed.ncbi.nlm.nih.gov/35077220/)
- [National Cancer Institute, BRCA Gene Changes](https://www.cancer.gov/about-cancer/causes-prevention/genetics/brca-fact-sheet) (reviewed July 2024)

## License

Code is released under the [MIT License](LICENSE). Data from ClinVar and UniProt remains under its sources' terms.
