import { useState } from 'react'
import { num, type Domain } from './api'

const LENGTH = 3418
const W = 800

interface Props {
  domains: Domain[]
  marker?: number | null        // one protein position to highlight
  bars?: { start: number; n: number }[]  // counts per bin, drawn above the protein
  binSize?: number
  color?: string
}

/** Protein map of BRCA2 (P51587) with UniProt features, plus an optional marker or histogram. */
export default function GeneMap({ domains, marker, bars, binSize = 50, color = '#257de0' }: Props) {
  const x = (pos: number) => ((pos - 1) / LENGTH) * W
  const barH = bars ? 120 : 0
  const top = barH + (marker ? 40 : 8) // room for the marker's label
  const max = Math.max(1, ...(bars ?? []).map(b => b.n))
  const H = top + 70
  const [hover, setHover] = useState<number | null>(null) // bin start under the pointer
  const hovered = bars?.find(b => b.start === hover)

  return (
    <div className="overflow-x-auto">
      <svg viewBox={`-10 0 ${W + 20} ${H}`} className="w-full min-w-[640px]" role="img"
      aria-label="BRCA2 protein map with BRC repeats, PALB2-binding region and TR2 region">
      {bars?.map(b => {
        const h = (b.n / max) * (barH - 22)
        const w = (binSize / LENGTH) * W
        return (
          <g key={b.start} onMouseEnter={() => setHover(b.start)} onMouseLeave={() => setHover(null)}
            onClick={() => setHover(b.start)}>
            {/* full-height hit area, so short bars are as easy to hover as tall ones */}
            <rect x={x(b.start)} width={w} y={0} height={barH} fill={hover === b.start ? '#f3f4f6' : 'transparent'} />
            <rect x={x(b.start) + 1} width={Math.max(1, w - 2)} y={barH - h} height={h} rx={2} fill={color} />
          </g>
        )
      })}
      {bars && (
        <text x={W} y={10} fontSize={11} fill={hovered ? '#191919' : '#666'} textAnchor="end">
          {hovered
            ? `Amino acids ${num(hovered.start)}–${num(Math.min(hovered.start + binSize - 1, LENGTH))}: ${num(hovered.n)} variant${hovered.n === 1 ? '' : 's'}`
            : `Tallest bar: ${num(max)} variants. Hover or tap a bar for its count.`}
        </text>
      )}

      <rect x={0} y={top} width={W} height={16} rx={3} fill="#e5e7eb" />
      {domains.map(d => (
        <rect key={d.name} x={x(d.start)} y={top} width={Math.max(3, x(d.end) - x(d.start))} height={16}
          rx={2} fill={d.name.startsWith('BRC') ? '#6a4ce2' : '#008a17'}>
          <title>{`${d.name}: ${d.start}–${d.end}`}</title>
        </rect>
      ))}

      {marker != null && (
        <g>
          <line x1={x(marker)} x2={x(marker)} y1={top - 20} y2={top + 20} stroke="#191919" strokeWidth={2} />
          <text x={x(marker)} y={top - 24} textAnchor={marker > LENGTH * 0.95 ? 'end' : marker < LENGTH * 0.05 ? 'start' : 'middle'}
            fontSize={12} fill="#191919">aa {Math.min(marker, LENGTH)}</text>
        </g>
      )}

      {[1, 500, 1000, 1500, 2000, 2500, 3000, 3418].map(t => (
        <text key={t} x={x(t)} y={top + 32} fontSize={11} fill="#666"
          textAnchor={t === 1 ? 'start' : t === 3418 ? 'end' : 'middle'}>{t}</text>
      ))}
      <g fontSize={11} fill="#444">
        <rect x={0} y={top + 46} width={10} height={10} rx={2} fill="#6a4ce2" />
        <text x={14} y={top + 55}>BRC repeats 1–8</text>
        <rect x={130} y={top + 46} width={10} height={10} rx={2} fill="#008a17" />
        <text x={144} y={top + 55}>PALB2-binding (N-terminus) and TR2 region (C-terminus)</text>
        <text x={W} y={top + 55} textAnchor="end">Amino acid position (UniProt P51587)</text>
      </g>
    </svg>
    </div>
  )
}
