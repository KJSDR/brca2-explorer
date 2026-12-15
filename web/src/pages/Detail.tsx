import { GROUP_HINT, NOT_FOUND, UNCERTAIN, nav, num, shortName, useGet, type Variant } from '../api'
import GeneMap from '../GeneMap'
import { Consequence, Disclaimer, GroupBadge, LoadError, Stars, StarsLegend } from '../ui'

export default function Detail({ id }: { id: number }) {
  const { data: v, error } = useGet<Variant>(`/api/variants/${id}`)

  if (error === '404' || error === '422') return (
    <div className="space-y-4">
      <p className="font-medium">{NOT_FOUND}</p>
      <Disclaimer />
      <a href="#/" className="text-sm text-blue-700 hover:underline">← Search</a>
    </div>
  )
  if (error) return <LoadError />
  if (!v) return <p className="text-gray-500">Loading…</p>

  const pos = v.protein_position
  const inDomain = pos ? v.domains.find(d => d.start <= pos && pos <= d.end) : undefined
  const REGION: Record<string, string> = { 'Interaction with PALB2': 'the PALB2-binding region', 'TR2 region': 'the TR2 region' }

  const rows: [string, React.ReactNode][] = [
    ['ClinVar classification', v.classification],
    ['Review status', <>
      <Stars n={v.stars} /> <span className="ml-2 text-gray-600">{v.review_status}</span>
      <div className="mt-1"><StarsLegend /></div>
    </>],
    ['Consequence', <Consequence key="c" c={v.consequence} />],
    ['Variant type', v.type],
    ['Protein change', <span key="p" className="break-all">{v.hgvs_p ?? '—'}</span>],
    ['rsID', v.rsid ?? '—'],
    ['ClinVar VariationID', v.variation_id],
    ['Last evaluated', v.last_evaluated ?? '—'],
  ]

  return (
    <div className="space-y-6">
      <div>
        {nav.inApp
          ? <button onClick={() => history.back()} className="text-sm text-blue-700 hover:underline">← Back</button>
          : <a href="#/" className="text-sm text-blue-700 hover:underline">← Search</a>}
        <h1 className="mt-2 break-words font-mono text-2xl font-semibold">{shortName(v.hgvs_c ?? v.name)}</h1>
        {v.name.length > 120
          ? <details className="mt-1 text-sm text-gray-500">
              <summary className="cursor-pointer">Full ClinVar name ({num(v.name.length)} characters)</summary>
              <p className="mt-1 max-h-40 overflow-y-auto break-all rounded bg-gray-100 p-2 font-mono">{v.name}</p>
            </details>
          : <p className="mt-1 break-all font-mono text-sm text-gray-500">{v.name}</p>}
      </div>

      <div className="rounded border bg-white p-4">
        <div className="text-lg"><GroupBadge group={v.group_name} /></div>
        <p className="mt-1 text-sm text-gray-600">{GROUP_HINT[v.group_name]}</p>
        {v.group_name === 'uncertain' && <p className="mt-2 font-medium">{UNCERTAIN}</p>}
      </div>

      <Disclaimer />

      <dl className="grid grid-cols-1 gap-x-6 gap-y-2 rounded border bg-white p-4 text-sm sm:grid-cols-[max-content_1fr]">
        {rows.map(([k, val]) => (
          <div key={k} className="contents">
            <dt className="text-gray-500">{k}</dt>
            <dd>{val}</dd>
          </div>
        ))}
      </dl>

      <section className="rounded border bg-white p-4">
        <h2 className="mb-2 font-medium">Position on the protein</h2>
        {v.protein_position
          ? <>
              <p className="mb-2 text-sm text-gray-700">
                {v.protein_position > 3418
                  ? 'The stop signal at the end of the protein, after amino acid 3,418.'
                  : <>Amino acid {num(v.protein_position)} of 3,418
                    {inDomain ? `, inside ${REGION[inDomain.name] ?? inDomain.name} (${inDomain.start}–${inDomain.end})` : ''}.</>}
              </p>
              <GeneMap domains={v.domains} marker={v.protein_position} />
            </>
          : <p className="text-sm text-gray-600">This variant has no protein position (for example, it is intronic or in an untranslated region).</p>}
      </section>

      <p>
        <a href={v.clinvar_url} target="_blank" rel="noreferrer" className="text-blue-700 hover:underline">
          View this variant on ClinVar ↗
        </a>
        <span className="ml-2 text-xs text-gray-500">Data downloaded {v.download_date}</span>
      </p>
    </div>
  )
}
