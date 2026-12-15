import { useGet } from '../api'
import { Disclaimer, LegendRow, LoadError } from '../ui'

interface Source { description: string; source: string; source_url: string }
interface Cancers {
  absolute_risk: Source & {
    items: { cancer: string; brca2_low: number; brca2_high: number; brca2_text: string
      general_low: number; general_high: number; general_text: string }[]
  }
  relative_risk: Source & { items: { cancer: string; rr: number; ci_low: number; ci_high: number }[] }
  other_estimates: Source & { items: { cancer: string; brca2_text: string; general_text: string; timeframe: string }[] }
  notes: { text: string; source: string; source_url: string }[]
}

const BRCA2 = '#257de0'
const GENERAL = '#f47230'
const link = 'text-blue-700 hover:underline'

function Cite({ s }: { s: { source: string; source_url: string } }) {
  return <>Source: <a href={s.source_url} target="_blank" rel="noreferrer" className={link}>{s.source}</a>.</>
}

// Charts are plain HTML so labels stay readable on any screen width. Positions are percentages of the track.
type Scale = (v: number) => number
const linear: Scale = v => v
const log100: Scale = v => (Math.log10(v) / 2) * 100 // 1× to 100×

function Track({ ticks, scale, children }: { ticks: number[]; scale: Scale; children: React.ReactNode }) {
  return (
    <div className="relative h-5">
      {ticks.map(t => <span key={t} className="absolute inset-y-0 w-px bg-gray-100" style={{ left: `${scale(t)}%` }} />)}
      {children}
    </div>
  )
}

/** A single value is a dot; a range is a bar. */
function Mark({ lo, hi, color, scale }: { lo: number; hi: number; color: string; scale: Scale }) {
  const a = scale(lo), b = scale(hi)
  return b - a < 1
    ? <span className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white"
        style={{ left: `${a}%`, background: color }} />
    : <span className="absolute top-1/2 h-2.5 -translate-y-1/2 rounded-full ring-2 ring-white"
        style={{ left: `${a}%`, width: `${b - a}%`, background: color }} />
}

function Axis({ ticks, scale, format }: { ticks: number[]; scale: Scale; format: (t: number) => string }) {
  return (
    <div className="relative mt-1 h-4 text-[11px] text-gray-500">
      {ticks.map(t => (
        <span key={t} className="absolute -translate-x-1/2" style={{ left: `${scale(t)}%` }}>{format(t)}</span>
      ))}
    </div>
  )
}

function RangePlot({ items }: { items: Cancers['absolute_risk']['items'] }) {
  const ticks = [0, 25, 50, 75, 100]
  return (
    <div className="px-3" role="img" aria-label="Risk by age 80 by cancer type">
      <div className="space-y-3">
        {items.map(d => (
          <div key={d.cancer} title={`${d.cancer}: ${d.brca2_text} with a harmful BRCA2 variant, ${d.general_text} in the general population`}>
            <div className="flex flex-wrap justify-between gap-x-3 text-sm">
              <span className="font-medium">{d.cancer}</span>
              <span className="text-gray-600">BRCA2 {d.brca2_text} · general {d.general_text}</span>
            </div>
            <Track ticks={ticks} scale={linear}><Mark lo={d.brca2_low} hi={d.brca2_high} color={BRCA2} scale={linear} /></Track>
            <Track ticks={ticks} scale={linear}><Mark lo={d.general_low} hi={d.general_high} color={GENERAL} scale={linear} /></Track>
          </div>
        ))}
      </div>
      <Axis ticks={ticks} scale={linear} format={t => `${t}%`} />
    </div>
  )
}

// As printed in Li et al.: values under 10 with 2 decimals (2.40), larger ones with 1 (44.0).
const fmt = (v: number) => v.toFixed(v < 10 ? 2 : 1)

/** Relative risk with 95% CI on a log scale. */
function RiskPlot({ items }: { items: Cancers['relative_risk']['items'] }) {
  const ticks = [1, 2, 5, 10, 20, 50, 100]
  return (
    <div className="px-3" role="img" aria-label="Relative risk by cancer type, log scale">
      <div className="relative space-y-3">
        {/* dashed line at 1×: no difference */}
        <span className="absolute inset-y-0 left-0 border-l border-dashed border-gray-400" />
        {items.map(d => (
          <div key={d.cancer} title={`${d.cancer}: ${d.rr} (95% CI ${d.ci_low} to ${d.ci_high})`}>
            <div className="flex flex-wrap justify-between gap-x-3 text-sm">
              <span className="font-medium">{d.cancer}</span>
              <span className="text-gray-600">{fmt(d.rr)}× (95% CI {fmt(d.ci_low)} to {fmt(d.ci_high)})</span>
            </div>
            <Track ticks={ticks} scale={log100}>
              <span className="absolute top-1/2 h-0.5 -translate-y-1/2" style={{
                left: `${log100(d.ci_low)}%`, width: `${log100(d.ci_high) - log100(d.ci_low)}%`, background: BRCA2 }} />
              <Mark lo={d.rr} hi={d.rr} color={BRCA2} scale={log100} />
            </Track>
          </div>
        ))}
      </div>
      <Axis ticks={ticks} scale={log100} format={t => `${t}×`} />
    </div>
  )
}

export default function Cancers() {
  const { data: c, error } = useGet<Cancers>('/api/cancers')
  if (error) return <LoadError />
  if (!c) return <p className="text-gray-500">Loading…</p>

  const abs = c.absolute_risk
  const bc = Object.fromEntries(abs.items.map(d => [d.cancer, d]))

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold">Cancers linked to harmful BRCA2 variants</h1>
        <p className="mt-2 text-sm text-gray-700">
          These numbers describe people with <strong>any</strong> harmful (pathogenic or likely pathogenic) BRCA2
          variant, as a group. They are not a prediction for one specific variant or one person.
        </p>
      </div>
      <Disclaimer />

      <section className="rounded border bg-white p-4">
        <h2 className="font-medium">Risk by age 80</h2>
        <p className="mb-2 text-sm text-gray-600">
          Percent of people who develop each cancer by age 80. Where the source gives a range, the bar spans it.
        </p>
        <div className="mb-3"><LegendRow items={[{ label: 'Harmful BRCA2 variant', color: BRCA2 }, { label: 'General population', color: GENERAL }]} /></div>
        <RangePlot items={abs.items} />
        <p className="mt-2 rounded bg-gray-50 p-3 text-sm text-gray-700">
          <strong>Reading these numbers:</strong> 69% for female breast cancer means that out of 100 women with a
          harmful BRCA2 variant, about 69 develop breast cancer by age 80 and about 31 do not. It is an average for
          the whole group, not a prediction for one person. Screening and prevention options exist; a genetic
          counselor can explain what they would mean for you.
        </p>
        <p className="mt-2 text-xs text-gray-500"><Cite s={abs} /></p>
      </section>

      <section className="rounded border bg-white p-4">
        <h2 className="font-medium">Relative risk</h2>
        <p className="mb-2 text-sm text-gray-600">
          How many times higher the risk is than for people without a harmful BRCA2 variant. Dots show the estimate,
          lines the 95% confidence interval. Log scale; the dashed line at 1× means no difference.
        </p>
        <RiskPlot items={c.relative_risk.items} />
        <p className="mt-2 text-xs text-gray-500">
          Relative risk is not lifetime risk: a large relative risk of a rare cancer can still be a small absolute
          risk. For example, male breast cancer is 44 times more common with a harmful BRCA2 variant, yet that is
          still about 7 in 100 men by age 80 (chart above). The study found no link with other cancers that earlier studies had suggested. <Cite s={c.relative_risk} />
        </p>
      </section>

      <section className="rounded border bg-white p-4">
        <h2 className="font-medium">Estimates differ between sources</h2>
        <p className="mb-3 text-sm text-gray-600">
          Studies use different families, countries and age cut-offs, so published numbers vary. Here is the same
          set of cancers from two sources.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b text-gray-600">
              <tr><th className="p-2">Cancer</th><th className="p-2">BC Cancer (by age 80)</th>
                <th className="p-2">US National Cancer Institute</th></tr>
            </thead>
            <tbody>
              {c.other_estimates.items.map(d => (
                <tr key={d.cancer} className="border-b last:border-0 align-top">
                  <td className="p-2">{d.cancer}</td>
                  <td className="p-2">{bc[d.cancer]?.brca2_text}
                    <div className="text-xs text-gray-500">general: {bc[d.cancer]?.general_text}</div></td>
                  <td className="p-2">{d.brca2_text}, {d.timeframe}
                    <div className="text-xs text-gray-500">general: {d.general_text}</div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-gray-500">
          <Cite s={abs} /> <Cite s={c.other_estimates} />
        </p>
      </section>

      <section className="rounded border bg-white p-4">
        <h2 className="mb-2 font-medium">Also worth knowing</h2>
        <ul className="list-disc space-y-2 pl-5 text-sm">
          {c.notes.map(n => (
            <li key={n.text}>{n.text}{' '}
              <span className="text-xs text-gray-500"><Cite s={n} /></span></li>
          ))}
        </ul>
      </section>
    </div>
  )
}
