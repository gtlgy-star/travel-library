import { useEffect, useMemo, useRef, useState } from 'react'
import { Maker } from './About'
import { BrandMark } from './BrandMark'
import { BundleShelf, PickBar } from './Bundles'
import type { Favorites } from './favorites'
import { Icon } from './Icons'
import { RemoveDialog, RemovalNotes } from './Remove'
import type { Removals } from './removals'
import { ShareAlert, ShareSwitch, type BundleRec, type Shares } from './Share'
import { Book, period } from './Shelf'
import type { Source } from './sources'
import { BRAND, useTheme } from './theme'
import { clipLabel, type Videos } from './video'
import type { AlbumSummary, LibraryIndex } from './types'

/** 위쪽 이름 카드: 누르면 서재 첫 화면으로 */
export function Brand({ onHome }: { onHome?: () => void }) {
  return (
    <a
      className="brand"
      href="#/"
      aria-label={onHome && `${BRAND} 첫 화면으로`}
      onClick={
        onHome &&
        ((e) => {
          e.preventDefault() // 이미 서재 안이므로 주소는 그대로 두고 화면만 되돌린다
          onHome()
        })
      }
    >
      <BrandMark slogan />
    </a>
  )
}

export function ThemeButton() {
  const { theme, toggle } = useTheme()
  const label = theme === 'dark' ? '밝은 테마' : '어두운 테마'
  return (
    <button className="ib theme-btn" onClick={toggle} aria-label={`${label}로 바꾸기`}>
      <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
      <span className="l">{label}</span>
    </button>
  )
}

/** 본인 서재 */
export function Library({
  source,
  shares,
  favorites,
  removals,
  index,
  videos,
  error,
  onReload,
  onSignOut,
}: {
  source: Source
  shares: Shares | null
  favorites: Favorites
  removals: Removals | null
  index: LibraryIndex | null
  videos: Videos
  error: string | null
  onReload: () => void
  onSignOut?: () => void
}) {
  const [year, setYear] = useState<number | null>(null)
  const [region, setRegion] = useState<string | null>(null)
  const [menu, setMenu] = useState(false)
  const [manage, setManage] = useState(false) // 공유 묶음 관리 펼침
  // 공유 묶음: 앨범 고르기 (editing: 고치는 묶음)
  const [pick, setPick] = useState<{ sel: Set<string>; editing: BundleRec | null } | null>(null)
  // 앨범 지우기: 표지를 눌러 고른다 (null: 아님, 'pick': 고르는 중)
  const [del, setDel] = useState<'pick' | AlbumSummary | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  // 여행 날짜가 최근인 것부터
  const albums = useMemo(() => [...(index?.albums ?? [])].sort((a, b) => b.start.localeCompare(a.start)), [index])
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

  const latest = albums[0]
  const rest = albums.slice(1)
  const favs = rest.filter((a) => favorites.has(a.id))
  const beside = [...favs, ...rest.filter((a) => !favorites.has(a.id))].slice(0, 12)

  // 메뉴 바깥을 누르거나 Esc 를 누르면 닫기
  useEffect(() => {
    if (!menu) return
    const down = (e: PointerEvent) => !menuRef.current?.contains(e.target as Node) && setMenu(false)
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(false)
    window.addEventListener('pointerdown', down)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('pointerdown', down)
      window.removeEventListener('keydown', key)
    }
  }, [menu])

  const togglePick = (id: string) =>
    setPick((p) => {
      if (!p) return p
      const sel = new Set(p.sel)
      if (sel.has(id)) sel.delete(id)
      else sel.add(id)
      return { ...p, sel }
    })
  const run = (fn: () => void) => () => {
    setMenu(false)
    fn()
  }

  // 열어 둔 메뉴 화면과 고른 연도·지역을 모두 풀고 맨 위로
  const home = () => {
    setMenu(false)
    setManage(false)
    setPick(null)
    setDel(null)
    pickYear(null)
    scrollTo(0, 0)
  }

  const intro = latest && (
    <>
      <p className="kick">최근 앨범</p>
      <h2>{latest.title}</h2>
      <p className="d">
        {latest.year}년 {period(latest)}
      </p>
      <a className="open" href={`#/album/${encodeURIComponent(latest.id)}`}>
        앨범 펼치기
      </a>
    </>
  )

  return (
    <div className="mem-wrap">
      <header className="head">
        <Brand onHome={home} />
        <div className="acts" ref={menuRef}>
          <ThemeButton />
          <button className="ib menu-btn" onClick={() => setMenu((m) => !m)} aria-expanded={menu} aria-label="메뉴">
            <Icon name="menu2" />
            <span className="l">메뉴</span>
          </button>
          {menu && (
            <div className="menu">
              {shares?.bundles && albums.length > 1 && (
                <button onClick={run(() => {
                  setDel(null)
                  setPick({ sel: new Set(), editing: null })
                })}>여러 권 묶어 공유</button>
              )}
              {shares?.bundles && shares.bundles.length > 0 && (
                <button onClick={run(() => setManage(true))}>공유 묶음 관리</button>
              )}
              <button onClick={run(onReload)}>새 앨범 확인</button>
              {removals && shares?.bundles && albums.length > 0 && !pick && (
                <button onClick={run(() => setDel('pick'))}>앨범 지우기</button>
              )}
              {onSignOut && <button onClick={run(onSignOut)}>로그아웃</button>}
            </div>
          )}
        </div>
      </header>

      {error && (
        <p className="error">
          {error}
          <button className="ib again" onClick={onReload}>
            다시 시도
          </button>
        </p>
      )}
      <ShareAlert shares={shares} />
      {removals && <RemovalNotes removals={removals} />}
      {favorites.error && <p className="error">{favorites.error}</p>}
      {!index && !error && <p className="wait">서재를 여는 중…</p>}
      {index && albums.length === 0 && <p className="wait">아직 앨범이 없습니다. 여행을 다녀오면 이곳에 꽂힙니다.</p>}

      {shares && manage && !pick && (
        <div className="manage">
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
          <button className="ib" onClick={() => setManage(false)}>
            공유 묶음 닫기
          </button>
        </div>
      )}

      {pick && <p className="pick-help">함께 보낼 앨범의 표지를 누르세요. 다시 누르면 빠집니다.</p>}

      {del && <p className="pick-help">지울 앨범의 표지를 누르세요. 한 번 더 확인한 뒤에 지웁니다.</p>}

      {latest && !pick && !del && (
        <>
          <section className="scene" aria-label="최근 앨범">
            <div className="stage3">
              <div className="main">
                <Book source={source} album={latest} thick={[7, 13]} lit />
              </div>
              <div className="txt">{intro}</div>
              <div className="side">
                {beside.slice(0, 3).map((a) => (
                  <Book key={a.id} source={source} album={a} thick={[4, 8]} lit />
                ))}
              </div>
            </div>
            <div className="board" />
          </section>
          <div className="txt m">{intro}</div>
          {beside.length > 0 && (
            <section className="strip-box">
              <h2>{favs.length ? '즐겨찾기와 최근 앨범' : '최근 앨범'}</h2>
              <div className="strip">
                {beside.map((a) => (
                  <div className="cell" key={a.id}>
                    <div className="put">
                      <Book source={source} album={a} thick={[3, 5]} lit={favorites.has(a.id)} />
                      <div className="board" />
                    </div>
                    <div className="cap">
                      <h3>{a.title}</h3>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}

      {albums.length > 0 && (
        <nav className="filters" aria-label="앨범 찾기">
          <div className="tabs">
            <button className={`tab${year === null ? ' on' : ''}`} aria-pressed={year === null} onClick={() => pickYear(null)}>
              전체
            </button>
            {years.map((y) => (
              <button key={y} className={`tab${year === y ? ' on' : ''}`} aria-pressed={year === y} onClick={() => pickYear(y)}>
                {y}
              </button>
            ))}
          </div>
          {regions.length > 1 && (
            <select className="sel" aria-label="지역" value={region ?? ''} onChange={(e) => setRegion(e.target.value || null)}>
              <option value="">모든 지역</option>
              {regions.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          )}
        </nav>
      )}

      {byYear.map(([y, list]) => (
        <section key={y} className="year">
          <div className="yl">
            <h2>{y}</h2>
            <p>{list.length}권</p>
          </div>
          <div className="shelf3">
            {list.map((a) => (
              <Cell
                key={a.id}
                source={source}
                album={a}
                shares={shares}
                favorites={favorites}
                film={clipLabel(videos[a.id])}
                picked={pick?.sel.has(a.id)}
                onPick={pick ? () => togglePick(a.id) : del ? () => setDel(a) : undefined}
              />
            ))}
          </div>
        </section>
      ))}

      {del && (
        <div className="pick-bar" role="region" aria-label="앨범 지우기">
          <span>지울 앨범 고르기</span>
          <div className="pick-actions">
            <button className="btn primary" onClick={() => setDel(null)}>
              그만두기
            </button>
          </div>
        </div>
      )}
      {del && del !== 'pick' && shares && removals && (
        <RemoveDialog
          key={del.id}
          source={source}
          album={del}
          shares={shares}
          removals={removals}
          onClose={() => setDel('pick')}
          onDone={() => {
            setDel(null)
            scrollTo(0, 0) // 되돌리기 안내가 맨 위에 있다
          }}
        />
      )}

      {index && <Maker />}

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

/** 연도 선반의 한 칸: 공유 스위치(책 위 오른쪽) · 책 · 선반 · 제목과 즐겨찾기 */
function Cell({
  source,
  album,
  shares,
  favorites,
  picked,
  onPick,
  film,
}: {
  source: Source
  album: AlbumSummary
  shares: Shares | null
  favorites: Favorites
  picked?: boolean
  onPick?: () => void
  /** 영상이 딸린 앨범: 작은 표시만 */
  film?: string | null
}) {
  const fav = favorites.has(album.id)
  return (
    <div className="cell">
      {shares && !onPick && (
        <div className="sh">
          <ShareSwitch shares={shares} album={album} shelf />
        </div>
      )}
      <div className="put">
        <Book source={source} album={album} thick={[4, 8]} lit={fav && !onPick} picked={picked} onPick={onPick} />
        <div className="board" />
      </div>
      <div className="cap">
        <h3>{album.title}</h3>
        {!onPick && (
          <button className="star" aria-pressed={fav} aria-label={`${album.title} 즐겨찾기`} onClick={() => favorites.toggle(album.id)}>
            <Icon name="star" />
          </button>
        )}
        <p>
          {period(album)}
          {film && (
            <span className="film">
              <Icon name="film" />
              {film}
            </span>
          )}
        </p>
      </div>
    </div>
  )
}
