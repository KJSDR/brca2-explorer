import { useState } from 'react'
import { CONSEQUENCE_INFO, DISCLAIMER, GROUP_COLOR, GROUP_INFO, GROUP_LABEL, type Group } from './api'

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

/**
 * A word with a dotted underline that shows its definition on hover, keyboard focus or tap.
 * The tip is position: fixed so a scrolling table around it cannot clip it.
 */
export function Term({ children, info }: { children: React.ReactNode; info?: string }) {
  const [at, setAt] = useState<{ x: number; y: number; below: boolean } | null>(null)
  if (!info) return <>{children}</>
  const show = (e: React.SyntheticEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const below = r.top < 120 // not enough room above
    setAt({ x: Math.max(8, Math.min(r.left, innerWidth - 264)), y: below ? r.bottom + 4 : r.top - 4, below })
  }
  const hide = () => setAt(null)
  return (
    <span tabIndex={0} onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide}
      className="cursor-help underline decoration-gray-400 decoration-dotted underline-offset-2">
      {children}
      {at && (
        <span role="tooltip" style={{ left: at.x, top: at.y, transform: at.below ? undefined : 'translateY(-100%)' }}
          className="pointer-events-none fixed z-50 block w-64 rounded bg-gray-900 px-2.5 py-1.5 text-left font-sans text-xs font-normal leading-snug text-white shadow-lg">
          {info}
        </span>
      )}
    </span>
  )
}

export const Consequence = ({ c }: { c: string }) => <Term info={CONSEQUENCE_INFO[c]}>{c}</Term>

/** Explains the filters picked on the Search page. */
export function FilterInfo({ group, consequence }: { group?: Group; consequence?: string }) {
  const items: [string, string][] = []
  if (group) items.push([GROUP_LABEL[group], GROUP_INFO[group]])
  if (consequence && CONSEQUENCE_INFO[consequence])
    items.push([consequence[0].toUpperCase() + consequence.slice(1), CONSEQUENCE_INFO[consequence]])
  if (!items.length) return null
  return (
    <dl className="space-y-1.5 rounded border border-gray-200 bg-white p-3 text-sm">
      {items.map(([k, v]) => (
        <div key={k}><dt className="inline font-medium">{k}: </dt><dd className="inline text-gray-700">{v}</dd></div>
      ))}
    </dl>
  )
}
