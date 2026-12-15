export type Group = 'harmful' | 'uncertain' | 'harmless' | 'conflicting' | 'other'

export interface VariantRow {
  variation_id: number
  name: string // ClinVar's full name; shown when there is no c. name on NM_000059.4
  hgvs_c: string | null
  hgvs_p: string | null
  consequence: string
  classification: string
  group_name: Group
  stars: number
  protein_position: number | null
}

export interface Domain { name: string; start: number; end: number }

export interface Variant extends VariantRow {
  rsid: string | null
  type: string
  review_status: string
  last_evaluated: string | null
  download_date: string
  clinvar_url: string
  domains: Domain[]
}

export interface SearchResult { query_kind: string; note: string | null; total: number; page: number; page_size: number; results: VariantRow[] }

export interface Stats {
  counts: { group_name: Group; consequence: string; n: number }[]
  positions: { bin_start: number; group_name: Group; n: number }[]
  stars: { group_name: Group; stars: number; n: number }[]
  domains: Domain[]
  meta: { download_date: string; dropped_multigene: string; total: string }
}

import { useEffect, useState } from 'react'

/**
 * Fetch JSON for a path (null = fetch nothing). Re-fetches when the path changes.
 * Each answer is stored with the path it belongs to, so an older answer is never shown for a newer path.
 */
export function useGet<T>(path: string | null): { data?: T; error?: string } {
  const [state, setState] = useState<{ path?: string; data?: T; error?: string }>({})
  useEffect(() => {
    if (path === null) return
    let live = true // a slower, older request must not overwrite a newer one
    get<T>(path).then(data => live && setState({ path, data }), (e: Error) => live && setState({ path, error: e.message }))
    return () => { live = false }
  }, [path])
  return state.path === path ? state : {}
}

/** Numbers as written in the page text (21,866), whatever the browser's language. */
export const num = (n: number | string) => Number(n).toLocaleString('en-US')

// Set once the visitor has moved between pages here, so "Back" never leaves the site.
export const nav = { inApp: false }

export async function get<T>(path: string): Promise<T> {
  const r = await fetch(path)
  if (!r.ok) throw new Error(String(r.status))
  return r.json()
}

export const GROUPS: Group[] = ['harmful', 'uncertain', 'harmless', 'conflicting', 'other']
export const CONSEQUENCES = ['frameshift', 'nonsense', 'splice site', 'missense', 'synonymous', 'in-frame', 'intronic', 'other']

export const GROUP_LABEL: Record<Group, string> = {
  harmful: 'Harmful',
  uncertain: 'Uncertain',
  harmless: 'Harmless',
  conflicting: 'Conflicting',
  other: 'Other',
}

export const GROUP_HINT: Record<Group, string> = {
  harmful: 'Pathogenic or likely pathogenic',
  uncertain: 'Uncertain significance',
  harmless: 'Benign or likely benign',
  conflicting: 'Submitters disagree',
  other: 'Not provided or other',
}

// Validated categorical palette, fixed order (see dataviz skill).
export const GROUP_COLOR: Record<Group, string> = {
  harmful: '#257de0',
  uncertain: '#f47230',
  harmless: '#00b894',
  conflicting: '#f2a600',
  other: '#ee7fac',
}

export const DISCLAIMER =
  'Educational information, not medical advice. Talk to a genetic counselor or doctor about your own result.'
export const NOT_FOUND = 'Not found here. This does not mean the variant is harmless.'
export const UNCERTAIN = 'There is not enough evidence to say whether this variant is harmful.'
