import { useEffect, useState } from 'react'
import { nav, useGet, type Stats } from './api'
import About from './pages/About'
import Cancers from './pages/Cancers'
import Detail from './pages/Detail'
import Explore from './pages/Explore'
import Search from './pages/Search'

// Hash routes: #/, #/variant/123, #/explore, #/cancers, #/about
function useRoute() {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const on = () => { nav.inApp = true; setHash(location.hash); window.scrollTo(0, 0) }
    addEventListener('hashchange', on)
    return () => removeEventListener('hashchange', on)
  }, [])
  return hash.replace(/^#/, '') || '/'
}

const NAV = [['/', 'Search'], ['/explore', 'Explore'], ['/cancers', 'Cancers'], ['/about', 'About']]

export default function App() {
  const route = useRoute()
  const [path] = route.split('?')
  const variant = path.match(/^\/variant\/(\d+)$/)
  // The date the ClinVar data was downloaded, so it moves forward on its own with each rebuild.
  const updated = useGet<Stats>('/api/stats').data?.meta.download_date

  let page
  if (variant) page = <Detail id={Number(variant[1])} />
  else if (path === '/explore') page = <Explore />
  else if (path === '/cancers') page = <Cancers />
  else if (path === '/about') page = <About />
  else page = <Search />

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      <header className="border-b bg-white">
        <nav className="mx-auto flex max-w-4xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-6">
          <a href="#/" className="flex items-center gap-3 text-lg font-semibold">
            <img src="/logo.png" alt="" className="h-16 w-auto" />
            BRCA2 Variant Explorer
          </a>
          <div className="flex gap-4 text-sm">
            {NAV.map(([to, label]) => (
              <a key={to} href={`#${to}`}
                className={path === to ? 'font-medium text-blue-700' : 'text-gray-600 hover:text-gray-900'}>
                {label}
              </a>
            ))}
          </div>
        </nav>
      </header>
      <main className="mx-auto max-w-4xl px-4 py-8">{page}</main>
      <footer className="mx-auto max-w-4xl px-4 pb-8 text-xs text-gray-500">
        Educational project. Data from ClinVar and UniProt. Not a medical tool.
        {updated && <> – Last updated {fmtDate(updated)}</>}
      </footer>
    </div>
  )
}

/** 2026-12-15 -> December 15, 2026. Read as a calendar date, so no time zone can shift it a day. */
function fmtDate(iso: string) {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
}
