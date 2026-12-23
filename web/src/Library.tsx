import { useEffect, useMemo, useState } from 'react'
import { BundleShelf, PickBar } from './Bundles'
import { ShareSwitch, type BundleRec, type Shares } from './Share'
import type { Source } from './sources'
import type { AlbumSummary, LibraryIndex } from './types'

function period(a: string, b: string) {
  const [y1, m1, d1] = a.split('-').map(Number)
  const [y2, m2, d2] = b.split('-').map(Number)
  if (a === b) return `${y1}. ${m1}. ${d1}`
  if (y1 === y2) return `${y1}. ${m1}. ${d1} — ${m2}. ${d2}`
  return `${y1}. ${m1}. ${d1} — ${y2}. ${m2}. ${d2}`
}

function nights(a: string, b: string) {
  const n = Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000)
  return n > 0 ? `${n}박 ${n + 1}일` : '당일'
}

function Cover({
  source,
  album,
  shares,
  picked,
  onPick,
}: {
  source: Source
  album: AlbumSummary
  shares: Shares | null
  picked?: boolean
  onPick?: () => void
}) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    source.image(album.cover).then((u) => alive && setUrl(u)).catch(() => {})
    return () => {
      alive = false
    }
  }, [source, album.cover])
  return (
    <div className={`card-box${onPick ? ' picking' : ''}${picked ? ' picked' : ''}`}>
    <a
      className="card"
      href={`#/album/${encodeURIComponent(album.id)}`}
      aria-pressed={onPick ? !!picked : undefined}
      onClick={
        onPick
          ? (e) => {
              e.preventDefault()
              onPick()
            }
          : undefined
      }
      style={album.colors ? ({ "--album-accent": album.colors.accent } as React.CSSProperties) : undefined}
    >
      <div className="cover">
        {url ? <img src={url} alt="" loading="lazy" /> : <div className="cover-ph" />}
        {onPick && <span className="pick-mark" aria-hidden>{picked ? '✓' : ''}</span>}
      </div>
      <div className="card-text">
        <h3>
          <span className="swatch" aria-hidden />
          {album.title}
        </h3>
        <p>
          {period(album.start, album.end)} <span className="dim">· {nights(album.start, album.end)}</span>
        </p>
        {album.regions.length > 0 && <p className="dim">{album.regions.slice(0, 4).join(' · ')}</p>}
      </div>
    </a>
    {shares && !onPick && <ShareSwitch shares={shares} album={album} />}
    </div>
  )
}

export function Library({
  source,
  shares,
  index,
  error,
  onReload,
  onSignOut,
}: {
  source: Source
  shares: Shares | null
  index: LibraryIndex | null
  error: string | null
  onReload: () => void
  onSignOut?: () => void
}) {
  const [year, setYear] = useState<number | null>(null)
  const [region, setRegion] = useState<string | null>(null)
  // 공유 묶음: 앨범 고르기 (editing: 고치는 묶음)
  const [pick, setPick] = useState<{ sel: Set<string>; editing: BundleRec | null } | null>(null)
  const albums = index?.albums ?? []
  const years = useMemo(() => [...new Set(albums.map((a) => a.year))].sort((a, b) => b - a), [albums])
  // 지역 목록은 고른 연도의 앨범에서만 (전체면 모든 앨범)
  const regions = useMemo(() => {
    const c = new Map<string, number>()
    albums
      .filter((a) => year === null || a.year === year)
      .forEach((a) => a.regions.forEach((r) => c.set(r, (c.get(r) ?? 0) + 1)))
    return [...c.entries()].sort((a, b) => b[1] - a[1]).map(([r]) => r)
  }, [albums, year])
  const pickYear = (y: number | null) => {
    setYear(y)
    setRegion(null) // 연도를 바꾸거나 전체를 누르면 지역 선택도 풀기
  }
  const shown = albums.filter((a) => (year === null || a.year === year) && (region === null || a.regions.includes(region)))
  const byYear = years
    .map((y) => [y, shown.filter((a) => a.year === y)] as const)
    .filter(([, list]) => list.length > 0)

  return (
    <div className="library">
      <header className="lib-head">
        <div>
          <p className="eyebrow">TRAVEL LIBRARY</p>
          <h1>여행 서재</h1>
          <p className="dim">
            {albums.length}권의 사진책{source.kind === 'local' && ' · 로컬 미리보기'}
          </p>
        </div>
        <div className="head-actions">
          {shares && shares.bundles && albums.length > 1 && !pick && (
            <button className="btn ghost" onClick={() => setPick({ sel: new Set(), editing: null })}>
              여러 권 묶어 공유
            </button>
          )}
          <button className="btn ghost" onClick={onReload} title="새 앨범 확인">
            새로고침
          </button>
          {onSignOut && (
            <button className="btn ghost" onClick={onSignOut}>
              로그아웃
            </button>
          )}
        </div>
      </header>

      {albums.length > 0 && (
        <nav className="filters">
          <div className="chips">
            <button className={`chip ${year === null && region === null ? 'on' : ''}`} onClick={() => pickYear(null)}>
              전체
            </button>
            {years.map((y) => (
              <button key={y} className={`chip ${year === y ? 'on' : ''}`} onClick={() => pickYear(year === y ? null : y)}>
                {y}
              </button>
            ))}
          </div>
          {regions.length > 1 && (
            <div className="chips">
              {regions.slice(0, 16).map((r) => (
                <button
                  key={r}
                  className={`chip small ${region === r ? 'on' : ''}`}
                  onClick={() => setRegion(region === r ? null : r)}
                >
                  {r}
                </button>
              ))}
            </div>
          )}
        </nav>
      )}

      {error && <p className="error">{error}</p>}
      {shares?.error && <p className="error">{shares.error}</p>}
      {!index && !error && <p className="dim pad">불러오는 중…</p>}
      {shares && !pick && (
        <BundleShelf
          shares={shares}
          albums={albums}
          onEdit={(b) =>
            setPick({
              sel: new Set(albums.filter((a) => b.folders.includes(shares.folderOf(a) ?? '')).map((a) => a.id)),
              editing: b,
            })
          }
        />
      )}
      {pick && (
        <p className="pick-help">
          함께 보낼 앨범의 표지를 누르세요. 다시 누르면 빠집니다.
        </p>
      )}
      {index && albums.length === 0 && (
        <p className="dim pad">아직 사진책이 없습니다. 여행을 다녀오면 자동으로 이곳에 꽂힙니다.</p>
      )}

      {byYear.map(([y, list]) => (
        <section key={y} className="shelf">
          <h2>{y}</h2>
          <div className="grid">
            {list.map((a) => (
              <Cover
                key={a.id}
                source={source}
                album={a}
                shares={shares}
                picked={pick?.sel.has(a.id)}
                onPick={
                  pick
                    ? () =>
                        setPick((p) => {
                          if (!p) return p
                          const sel = new Set(p.sel)
                          if (sel.has(a.id)) sel.delete(a.id)
                          else sel.add(a.id)
                          return { ...p, sel }
                        })
                    : undefined
                }
              />
            ))}
          </div>
        </section>
      ))}
      {pick && shares && (
        <PickBar
          key={pick.editing?.id ?? 'new'}
          shares={shares}
          picked={albums.filter((a) => pick.sel.has(a.id))}
          editing={pick.editing}
          onCancel={() => setPick(null)}
          onDone={() => setPick(null)}
        />
      )}
    </div>
  )
}
