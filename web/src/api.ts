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

/** Plain-language meaning of each consequence, as assigned in pipeline/build.py. */
export const CONSEQUENCE_INFO: Record<string, string> = {
  frameshift: 'Adds or removes letters in a number that is not a multiple of 3. The DNA is read in 3-letter "words", '
    + 'so everything after the change is read wrongly and the protein is usually cut short.',
  nonsense: 'Changes the code so it reads "stop" too early. The protein is cut short at that point.',
  'splice site': 'Sits at an edge where an exon meets an intron. Cells use these edges to cut and join the gene\'s '
    + 'message, so a change here can make them skip or keep the wrong piece.',
  missense: 'Swaps one amino acid (a protein building block) for another. Some swaps change nothing; '
    + 'others break the protein.',
  synonymous: 'Changes a DNA letter but not the amino acid it codes for, so the protein stays the same. '
    + 'Also called "silent".',
  'in-frame': 'Adds or removes whole 3-letter words. The protein gains or loses a few amino acids '
    + 'but is otherwise read correctly.',
  intronic: 'Inside an intron, the part of the gene that is cut out before the protein is made, '
    + 'and away from its edges.',
  other: 'Changes that fit none of the types above, for example in the untranslated ends of the gene, '
    + 'or large deletions and duplications.',
}

/** What each classification means, in more words than GROUP_HINT. */
export const GROUP_INFO: Record<Group, string> = {
  harmful: 'ClinVar classifies these as pathogenic or likely pathogenic: there is enough evidence that they '
    + 'raise cancer risk.',
  uncertain: 'Variants of uncertain significance. There is not yet enough evidence to say whether they are harmful.',
  harmless: 'ClinVar classifies these as benign or likely benign: the evidence says they do not raise cancer risk.',
  conflicting: 'Labs that sent results to ClinVar disagree about these, so no single answer is given.',
  other: 'No classification was given, or one that fits none of the groups above (for example "drug response").',
}

/**
 * Some names spell out hundreds of inserted DNA letters or dozens of amino acids. Long runs are cut short with a
 * count: c.156_157insGCCGGG…(292 nt), p.Ala1799_Tyr1800insSerLeuSer…Ter(25 aa). The last amino acid is kept, so a
 * stop (Ter) stays visible. The full name stays on the variant page.
 */
export const shortName = (s: string) => s
  .replace(/[ACGTN]{16,}/g, m => `${m.slice(0, 6)}…(${m.length} nt)`)
  .replace(/(?:[A-Z][a-z]{2}){6,}/g, m => `${m.slice(0, 9)}…${m.slice(-3)}(${m.length / 3} aa)`)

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
