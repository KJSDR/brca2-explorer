import { useEffect, useRef, useState } from 'react'
import { GROUP_COLOR, GROUP_LABEL, get, shortName, type Group } from './api'

interface Suggestion { variation_id: number; name: string; hgvs_c: string | null; hgvs_p: string | null; group_name: Group }

/** Search input with autocomplete: suggests variants whose name starts with what was typed. */
export default function SearchBox({ value, onChange, onSubmit }: {
  value: string
  onChange: (v: string) => void
  onSubmit: (v: string) => void
}) {
  const [items, setItems] = useState<Suggestion[]>([])
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const typed = useRef(false) // only suggest after the user types

  useEffect(() => {
    if (!typed.current || value.trim().length < 2) { setItems([]); return }
    let live = true
    const t = setTimeout(() => {
      get<Suggestion[]>(`/api/suggest?q=${encodeURIComponent(value.trim())}`)
        .then(r => { if (live) { setItems(r); setActive(-1) } })
        .catch(() => live && setItems([]))
    }, 150)
    return () => { live = false; clearTimeout(t) }
  }, [value])

  const pick = (s: Suggestion) => { setOpen(false); location.hash = `/variant/${s.variation_id}` }
  const show = open && items.length > 0

  function onKeyDown(e: React.KeyboardEvent) {
    if (!show) return
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(a => (a + 1) % items.length) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(a => (a <= 0 ? items.length - 1 : a - 1)) }
    else if (e.key === 'Escape') setOpen(false)
    else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); pick(items[active]) }
  }

  return (
    <form onSubmit={e => { e.preventDefault(); setOpen(false); onSubmit(value.trim()) }} className="flex gap-2">
      <div className="relative flex-1">
        <input value={value} aria-label="Variant" autoComplete="off" role="combobox"
          aria-expanded={show} aria-controls="suggestions" aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `suggestion-${active}` : undefined}
          onChange={e => { typed.current = true; setOpen(true); onChange(e.target.value) }}
          onKeyDown={onKeyDown}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          placeholder="Start typing: c.5946, S1982, 6174, rs8035…"
          className="w-full rounded border border-gray-300 bg-white px-3 py-2" />
        {show && (
          <ul id="suggestions" role="listbox"
            className="absolute z-10 mt-1 w-full overflow-hidden rounded border bg-white shadow-lg">
            {items.map((s, i) => (
              <li key={s.variation_id} id={`suggestion-${i}`} role="option" aria-selected={i === active}
                onMouseDown={e => { e.preventDefault(); pick(s) }} onMouseEnter={() => setActive(i)}
                className={`flex cursor-pointer items-center gap-3 px-3 py-2 text-sm ${i === active ? 'bg-blue-50' : ''}`}>
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: GROUP_COLOR[s.group_name] }}
                  title={GROUP_LABEL[s.group_name]} aria-hidden />
                <span className="sr-only">{GROUP_LABEL[s.group_name]}:</span>
                <span className="truncate font-mono">{shortName(s.hgvs_c ?? s.name)}</span>
                <span className="ml-auto max-w-[45%] shrink-0 truncate font-mono text-gray-500">{s.hgvs_p && shortName(s.hgvs_p)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <button className="rounded bg-blue-700 px-4 py-2 text-white hover:bg-blue-800">Search</button>
    </form>
  )
}
