import { useState } from 'react'
import { CONSEQUENCES, GROUPS, GROUP_LABEL, NOT_FOUND, num, shortName, useGet, type Group, type SearchResult } from '../api'
import SearchBox from '../SearchBox'
import { Consequence, Disclaimer, FilterInfo, GroupBadge, Stars, StarsLegend } from '../ui'

const EXAMPLES = ['c.5946del', 'p.Lys3326Ter', 'K3326*', '6174delT', 'rs80359550', '9325']

// Search state lives in the URL hash, so it is never sent to the server's logs as a page URL.
function readParams() {
  return new URLSearchParams(location.hash.split('?')[1] ?? '')
}

export default function Search() {
  const params = readParams()
  const [input, setInput] = useState(params.get('q') ?? '')
  const q = params.get('q') ?? ''
  const group = params.get('group') ?? ''
  const consequence = params.get('consequence') ?? ''
  const page = Math.max(1, Math.floor(Number(params.get('page'))) || 1) // a hand-edited URL can hold anything
  const active = Boolean(q || group || consequence)

  // Back/Forward changes the URL; the box follows it.
  const [shownQ, setShownQ] = useState(q)
  if (q !== shownQ) {
    setShownQ(q)
    setInput(q)
  }

  const api = new URLSearchParams({ q, page: String(page) })
  if (group) api.set('group', group)
  if (consequence) api.set('consequence', consequence)
  const { data, error } = useGet<SearchResult>(active ? `/api/variants?${api}` : null)

  function go(changes: Record<string, string>) {
    const p = readParams()
    for (const [k, v] of Object.entries({ page: '1', ...changes })) {
      if (v) p.set(k, v)
      else p.delete(k)
    }
    location.hash = `/?${p}`
  }

  const pages = data ? Math.ceil(data.total / data.page_size) : 0
  const filterInfo = <FilterInfo group={(GROUPS as string[]).includes(group) ? group as Group : undefined}
    consequence={consequence} />

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Search BRCA2 variants</h1>
        <p className="mt-1 text-sm text-gray-600">
          Look up how ClinVar classifies a BRCA2 variant.
        </p>
      </div>

      <SearchBox value={input} onChange={setInput} onSubmit={q => go({ q })} />

      <div className="flex flex-wrap gap-3 text-sm">
        <select value={group} onChange={e => go({ group: e.target.value })} aria-label="Classification"
          className="rounded border border-gray-300 bg-white px-2 py-1">
          <option value="">All classifications</option>
          {GROUPS.map(g => <option key={g} value={g}>{GROUP_LABEL[g]}</option>)}
        </select>
        <select value={consequence} onChange={e => go({ consequence: e.target.value })} aria-label="Consequence"
          className="rounded border border-gray-300 bg-white px-2 py-1">
          <option value="">All consequences</option>
          {CONSEQUENCES.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      {!active && (
        <p className="text-sm text-gray-600">
          Try:{' '}
          {EXAMPLES.map(ex => (
            <button key={ex} onClick={() => { setInput(ex); go({ q: ex }) }}
              className="mr-2 font-mono text-blue-700 hover:underline">{ex}</button>
          ))}
        </p>
      )}

      {error && <p className="text-red-700">Something went wrong. Please try again.</p>}

      {data?.note && <p className="rounded border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">{data.note}</p>}

      {data && data.total === 0 && (
        <div className="space-y-3"><p className="font-medium">{NOT_FOUND}</p><Disclaimer />{filterInfo}</div>
      )}

      {data && data.total > 0 && page > pages && (
        <p>Page {page} is past the end. <button onClick={() => go({})} className="text-blue-700 underline">Go to page 1</button></p>
      )}

      {data && data.total > 0 && page <= pages && (
        <div className="space-y-3">
          <Disclaimer />
          {filterInfo}
          <p className="text-sm text-gray-600">{num(data.total)} variant{data.total > 1 && 's'}</p>
          <div className="overflow-x-auto rounded border bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-gray-50 text-gray-600">
                <tr><th className="p-2">Variant</th><th className="hidden p-2 sm:table-cell">Protein</th><th className="hidden p-2 sm:table-cell">Type</th>
                  <th className="p-2">Classification</th><th className="p-2">Review</th></tr>
              </thead>
              <tbody>
                {data.results.map(v => (
                  <tr key={v.variation_id} className="border-b last:border-0 hover:bg-gray-50">
                    <td className="max-w-xs break-words p-2 font-mono">
                      <a href={`#/variant/${v.variation_id}`} title={v.hgvs_c ?? v.name}
                        className="text-blue-700 hover:underline">
                        {shortName(v.hgvs_c ?? v.name)}
                      </a>
                    </td>
                    <td className="hidden max-w-[14rem] break-words p-2 font-mono sm:table-cell" title={v.hgvs_p ?? undefined}>{v.hgvs_p ? shortName(v.hgvs_p) : '—'}</td>
                    <td className="hidden p-2 sm:table-cell"><Consequence c={v.consequence} /></td>
                    <td className="p-2"><GroupBadge group={v.group_name} /></td>
                    <td className="p-2"><Stars n={v.stars} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <StarsLegend />
          {pages > 1 && (
            <div className="flex items-center gap-3 text-sm">
              <button disabled={page <= 1} onClick={() => go({ page: String(page - 1) })}
                className="rounded border bg-white px-3 py-1 disabled:opacity-40">Previous</button>
              <span>Page {page} of {pages}</span>
              <button disabled={page >= pages} onClick={() => go({ page: String(page + 1) })}
                className="rounded border bg-white px-3 py-1 disabled:opacity-40">Next</button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
