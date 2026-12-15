import { useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { CONSEQUENCES, CONSEQUENCE_INFO, GROUPS, GROUP_COLOR, GROUP_LABEL, num, useGet, type Group, type Stats } from '../api'
import GeneMap from '../GeneMap'
import { Consequence, LegendRow, LoadError } from '../ui'

const axis = { fontSize: 12, fill: '#666' }
const STARS = [0, 1, 2, 3]  // no BRCA2 variant has 4 stars (practice guideline)
// Ordinal blue ramp (reference palette steps 250, 350, 600, 700): more stars, darker.
const STAR_COLOR = ['#84b9f3', '#519ced', '#1757ac', '#0e3d7e']

/** Y-axis label that shows the consequence's definition on hover (HTML inside the SVG, so it can reuse Term). */
function ConsequenceTick({ x, y, payload }: { x?: number; y?: number; payload?: { value: string } }) {
  return (
    <foreignObject x={(x ?? 0) - 92} y={(y ?? 0) - 10} width={88} height={20}>
      <div className="text-right text-xs leading-5 text-[#666]"><Consequence c={payload?.value ?? ''} /></div>
    </foreignObject>
  )
}

/** Bar tooltip: counts per classification, then what the consequence means. */
function ConsequenceTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null
  return (
    <div className="max-w-xs rounded border bg-white p-2.5 text-xs shadow">
      <p className="font-medium">{label}</p>
      <ul className="mt-1 space-y-0.5">
        {payload.map((p: any) => (
          <li key={p.dataKey} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: p.color }} />
            {p.name}<span className="ml-auto pl-3 tabular-nums">{num(p.value)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 border-t pt-2 text-gray-600">{CONSEQUENCE_INFO[label]}</p>
    </div>
  )
}

export default function Explore() {
  const { data: s, error } = useGet<Stats>('/api/stats')
  const [posGroup, setPosGroup] = useState<Group>('harmful')

  const byGroup = useMemo(() => GROUPS.map(g => ({
    group: GROUP_LABEL[g], key: g,
    n: s?.counts.filter(c => c.group_name === g).reduce((a, c) => a + c.n, 0) ?? 0,
  })), [s])

  const byConsequence = useMemo(() => CONSEQUENCES.map(c => {
    const row: Record<string, string | number> = { consequence: c }
    for (const g of GROUPS) row[g] = s?.counts.find(x => x.consequence === c && x.group_name === g)?.n ?? 0
    return row
  }), [s])

  const byStars = useMemo(() => GROUPS.map(g => {
    const rows = s?.stars.filter(x => x.group_name === g) ?? []
    const total = rows.reduce((a, r) => a + r.n, 0) || 1
    const row: Record<string, string | number> = { group: GROUP_LABEL[g] }
    for (const k of STARS) row[k] = Math.round(((rows.find(r => r.stars === k)?.n ?? 0) / total) * 1000) / 10
    return row
  }), [s])

  if (error) return <LoadError />
  if (!s) return <p className="text-gray-500">Loading…</p>

  const bars = s.positions.filter(p => p.group_name === posGroup).map(p => ({ start: p.bin_start, n: p.n }))

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold">Explore</h1>
        <p className="mt-1 text-sm text-gray-600">
          All {num(s.meta.total)} BRCA2 variants in ClinVar (GRCh38), downloaded {s.meta.download_date}.
        </p>
      </div>

      <section className="rounded border bg-white p-4">
        <h2 className="font-medium">Variants by classification</h2>
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={byGroup} layout="vertical" margin={{ left: 20, right: 60 }}>
            <XAxis type="number" tick={axis} tickFormatter={num} axisLine={false} tickLine={false} />
            <YAxis type="category" dataKey="group" tick={axis} width={90} axisLine={false} tickLine={false} />
            <CartesianGrid horizontal={false} stroke="#eee" />
            <Tooltip cursor={{ fill: '#f3f4f6' }} formatter={(n) => [num(Number(n)), 'Variants']} />
            <Bar dataKey="n" isAnimationActive={false} radius={[0, 4, 4, 0]} barSize={22}
              shape={(p: any) => <rect {...p} fill={GROUP_COLOR[p.payload.key as Group]} rx={4} />}>
              <LabelList dataKey="n" position="right" fontSize={12} fill="#191919"
                formatter={(n) => num(Number(n))} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
        <p className="text-xs text-gray-500">
          Conflicting means submitters to ClinVar disagree. It is kept separate and never counted as harmful or harmless.
        </p>
      </section>

      <section className="rounded border bg-white p-4">
        <h2 className="font-medium">How much evidence is behind each classification</h2>
        <p className="mb-2 text-sm text-gray-600">
          Share of variants by ClinVar review stars. 3 stars means an expert panel reviewed it; 0 means no criteria
          were given.
        </p>
        <LegendRow items={STARS.map(k => ({ label: `${k} star${k === 1 ? '' : 's'}`, color: STAR_COLOR[k] }))} />
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={byStars} layout="vertical" margin={{ left: 20, right: 20 }}>
            <XAxis type="number" domain={[0, 100]} unit="%" tick={axis} axisLine={false} tickLine={false} />
            <YAxis type="category" dataKey="group" tick={axis} width={90} axisLine={false} tickLine={false} />
            <Tooltip cursor={{ fill: '#f3f4f6' }} formatter={(v, name) => [`${v}%`, `${name} stars`]} />
            {STARS.map(k => (
              <Bar key={k} dataKey={String(k)} name={String(k)} stackId="s" isAnimationActive={false}
                fill={STAR_COLOR[k]} stroke="#fff" strokeWidth={1} barSize={22} />
            ))}
          </BarChart>
        </ResponsiveContainer>
        <p className="text-xs text-gray-500">
          Conflicting variants always get 1 star in ClinVar, because submitters disagree.
        </p>
      </section>

      <section className="rounded border bg-white p-4">
        <h2 className="font-medium">Variants by consequence</h2>
        <p className="mb-2 text-sm text-gray-600">
          What kind of change each variant makes to the DNA. Hover a type, or its bar, to see what it means.
        </p>
        <LegendRow items={GROUPS.map(g => ({ label: GROUP_LABEL[g], color: GROUP_COLOR[g] }))} />
        <ResponsiveContainer width="100%" height={340}>
          <BarChart data={byConsequence} layout="vertical" margin={{ left: 20, right: 20 }}>
            <XAxis type="number" tick={axis} tickFormatter={num} axisLine={false} tickLine={false} />
            <YAxis type="category" dataKey="consequence" tick={<ConsequenceTick />} width={96} axisLine={false} tickLine={false} />
            <CartesianGrid horizontal={false} stroke="#eee" />
            <Tooltip cursor={{ fill: '#f3f4f6' }} content={<ConsequenceTooltip />} />
            {GROUPS.map(g => (
              <Bar key={g} dataKey={g} name={GROUP_LABEL[g]} stackId="a" isAnimationActive={false} fill={GROUP_COLOR[g]}
                stroke="#fff" strokeWidth={1} barSize={22} />
            ))}
          </BarChart>
        </ResponsiveContainer>
        <p className="text-xs text-gray-500">
          The type of change does not decide the classification. For example, c.9976A&gt;T (p.Lys3326Ter) is a nonsense
          variant that ClinVar classifies as benign.
        </p>
      </section>

      <section className="rounded border bg-white p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-medium">Where variants fall along the protein</h2>
          <select value={posGroup} onChange={e => setPosGroup(e.target.value as Group)} aria-label="Classification"
            className="rounded border border-gray-300 px-2 py-1 text-sm">
            {GROUPS.map(g => <option key={g} value={g}>{GROUP_LABEL[g]}</option>)}
          </select>
        </div>
        <GeneMap domains={s.domains} bars={bars} color={GROUP_COLOR[posGroup]} />
        <p className="mt-2 text-xs text-gray-500">
          Variants with a protein position, counted per 50 amino acids. Intronic and untranslated variants are not shown.
          Hover or tap a bar for its count.
        </p>
      </section>
    </div>
  )
}
