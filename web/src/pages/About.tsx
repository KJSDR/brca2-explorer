import { num, useGet, type Stats } from '../api'
import { LoadError } from '../ui'

export default function About() {
  const { data: s, error } = useGet<Stats>('/api/stats')
  const link = 'text-blue-700 hover:underline'

  return (
    <div className="max-w-2xl space-y-6 text-sm leading-relaxed">
      <h1 className="text-2xl font-semibold">About</h1>
      <p>
        BRCA2 Variant Explorer is an educational portfolio project. It lets you look up how ClinVar classifies a
        BRCA2 variant and see which cancers harmful BRCA2 variants are linked to. It is not a medical tool.
      </p>

      <section>
        <h2 className="mb-1 text-base font-medium">Sources</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li><a className={link} href="https://www.ncbi.nlm.nih.gov/clinvar/">ClinVar</a> (NCBI), file
            variant_summary.txt.gz. GRCh38 rows for BRCA2 only. Transcript NM_000059.4; 36 older
            records named on NM_000059.3 are included, as both versions number the coding sequence the same way.</li>
          <li><a className={link} href="https://www.uniprot.org/uniprotkb/P51587">UniProt P51587</a> for the
            protein length (3,418 amino acids) and the regions on the gene map.</li>
          <li>Cancer risks: <a className={link} href="https://www.bccancer.bc.ca/coping-and-support-site/Documents/Hereditary%20Cancer%20Program/BRCA2.pdf">BC Cancer</a>,{' '}
            <a className={link} href="https://pubmed.ncbi.nlm.nih.gov/35077220/">Li et al., JCO 2022</a> and the{' '}
            <a className={link} href="https://www.cancer.gov/about-cancer/causes-prevention/genetics/brca-fact-sheet">US National Cancer Institute</a>.</li>
        </ul>
      </section>

      <section>
        <h2 className="mb-1 text-base font-medium">Data date</h2>
        {s ? (
          <p>ClinVar data downloaded {s.meta.download_date}: {num(s.meta.total)} variants.
            {' '}{s.meta.dropped_multigene} large deletions or duplications covering several genes were left out.</p>
        ) : error ? <LoadError /> : <p className="text-gray-500">Loading…</p>}
      </section>

      <section>
        <h2 className="mb-1 text-base font-medium">Limits</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>Every classification comes from ClinVar as is. This site never guesses whether a variant is harmful.</li>
          <li>ClinVar changes over time. A classification here may be out of date.</li>
          <li>"Consequence" (frameshift, missense, …) is read from the variant's name. It describes the change, not
            whether it is harmful. It matches ClinVar's own annotation for 99.4% of variants (checked December 2026).</li>
          <li>Cancer risks apply to harmful BRCA2 variants as a group, never to one variant or one person.</li>
          <li>A variant missing from this site is not proof that it is harmless.</li>
          <li>Search terms are not logged.</li>
        </ul>
      </section>

      <p className="font-medium">
        Educational information, not medical advice. Talk to a genetic counselor or doctor about your own result.
      </p>
    </div>
  )
}
