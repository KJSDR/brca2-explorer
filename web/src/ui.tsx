import { DISCLAIMER, GROUP_COLOR, GROUP_LABEL, type Group } from './api'

export function LoadError() {
  return (
    <p className="text-red-700">
      Could not load the data. <button onClick={() => location.reload()} className="underline">Try again</button>
    </p>
  )
}

export function Disclaimer() {
  return <p className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{DISCLAIMER}</p>
}

export function GroupBadge({ group }: { group: Group }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-sm">
      <span className="h-2.5 w-2.5 rounded-full" style={{ background: GROUP_COLOR[group] }} />
      {GROUP_LABEL[group]}
    </span>
  )
}

const STAR_MEANING = [
  'No criteria given',
  'One lab, or labs disagree',
  'Several labs agree',
  'Reviewed by an expert panel',
  'Practice guideline',
]

export function Stars({ n }: { n: number }) {
  const label = `${n} of 4 review stars: ${STAR_MEANING[n]}`
  return (
    <span title={label} aria-label={label}>
      <span className="text-amber-500">{'★'.repeat(n)}</span>
      <span className="text-gray-300">{'★'.repeat(4 - n)}</span>
    </span>
  )
}

export function LegendRow({ items }: { items: { label: string; color: string }[] }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-700">
      {items.map(i => (
        <span key={i.label} className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: i.color }} />{i.label}
        </span>
      ))}
    </div>
  )
}

/** Stars measure how well reviewed a classification is, not how harmful a variant is. */
export function StarsLegend() {
  return (
    <details className="text-xs text-gray-500">
      <summary className="cursor-pointer">
        Review stars show how well reviewed ClinVar's classification is, not how harmful the variant is.
        3 stars is the highest any BRCA2 variant has.
      </summary>
      <ul className="mt-2 space-y-0.5 pl-4">
        {STAR_MEANING.map((m, n) => <li key={n}><Stars n={n} /> <span className="ml-1">{m}</span></li>).reverse()}
      </ul>
    </details>
  )
}
