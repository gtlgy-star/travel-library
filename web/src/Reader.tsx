import { PageFlip } from 'page-flip'
import { useCallback, useEffect, useRef, useState } from 'react'
import { OutputDialog } from './Output'
import { pagesName } from './range'
import { ShareSwitch, type Shares } from './Share'
import type { Source } from './sources'
import type { Album, AlbumSummary, PageInfo } from './types'
import { Zoom } from './Zoom'

const PRELOAD_AHEAD = 4
const PRELOAD_BEHIND = 2
const MODE_KEY = 'tpb.view.mode'
const HELP_KEY = 'tpb.help.v1'

type Mode = 1 | 2

function savedMode(): Mode {
  return localStorage.getItem(MODE_KEY) === '1' ? 1 : 2 // 처음엔 책처럼 두 쪽씩 모아 보기
}

const canFullscreen = typeof document !== 'undefined' && !!document.documentElement.requestFullscreen

export function Reader({
  source,
  summary,
  startPage,
  shares,
  sharedId,
}: {
  source: Source
  summary: AlbumSummary
  startPage: number
  /** 본인 서재: 공유 스위치 */
  shares?: Shares | null
  /** 공유 링크로 본 경우의 폴더 ID (서재로 돌아가기 없음) */
  sharedId?: string
}) {
  const [album, setAlbum] = useState<Album | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [page, setPage] = useState(startPage)
  const [mode, setModeState] = useState<Mode>(savedMode)
  const [bars, setBars] = useState(true)
  const [help, setHelp] = useState(() => !localStorage.getItem(HELP_KEY))
  const [zoom, setZoom] = useState<{ paths: string[]; place: string | null; when: string; pages?: number[] } | null>(null)
  const [output, setOutput] = useState<'pdf' | 'print' | null>(null)
  const [view, setView] = useState<number[]>([0])
  const [wrapW, setWrapW] = useState<number | null>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const bookRef = useRef<HTMLDivElement>(null)
  const flipRef = useRef<PageFlip | null>(null)
  const imgsRef = useRef<HTMLImageElement[]>([])
  const requested = useRef(new Set<number>())
  const pageRef = useRef(startPage)

  const base = summary.folder
  const total = album?.pages.length ?? summary.page_count

  const setMode = (m: Mode, remember = true) => {
    setModeState(m)
    if (remember) localStorage.setItem(MODE_KEY, String(m))
  }

  useEffect(() => {
    source
      .json<Album>(`${base}/album.json`)
      .then(setAlbum)
      .catch((e) => setError(String(e?.message ?? e)))
  }, [source, base])

  /** 화면에 그려질 크기에 맞춰 작은/큰 페이지 이미지 선택 */
  const pick = useCallback(
    (p: PageInfo) => {
      const w = (bookRef.current?.clientWidth ?? 800) / (flipRef.current?.getOrientation() === 'portrait' ? 1 : 2)
      return w * (window.devicePixelRatio || 1) > 850 ? p.file : p.small
    },
    [],
  )

  const ensure = useCallback(
    (i: number) => {
      if (!album || i < 0 || i >= album.pages.length || requested.current.has(i)) return
      requested.current.add(i)
      const p = album.pages[i]
      const img = imgsRef.current[i]
      const want = pick(p)
      // 작은 이미지를 먼저 보여 주고, 필요하면 큰 이미지로 교체
      source
        .image(`${base}/${p.small}`)
        .then((u) => {
          if (!img.src) img.src = u
          if (want !== p.small) return source.image(`${base}/${want}`).then((big) => (img.src = big))
        })
        .catch(() => requested.current.delete(i))
    },
    [album, base, pick, source],
  )

  const preloadAround = useCallback(
    (i: number) => {
      ensure(i)
      ensure(i + 1)
      for (let k = 2; k <= PRELOAD_AHEAD; k++) ensure(i + k)
      for (let k = 1; k <= PRELOAD_BEHIND; k++) ensure(i - k)
    },
    [ensure],
  )

  // 책이 들어갈 자리 크기: 남은 공간에 쪽 비율(1쪽 4:5, 2쪽 8:5)을 맞춘다
  useEffect(() => {
    const st = stageRef.current
    if (!st || !album) return
    const ratio = (album.page_width / album.page_height) * mode
    const fit = () => {
      const w = st.clientWidth - 8
      const h = st.clientHeight - 8
      setWrapW(Math.max(200, Math.floor(Math.min(w, h * ratio))))
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(st)
    return () => ro.disconnect()
  }, [album, mode])

  // 크기가 바뀌면 책도 다시 맞춘다 (page-flip 은 창 크기 변화만 감지하므로 알려 준다)
  useEffect(() => {
    if (wrapW) window.dispatchEvent(new Event('resize'))
  }, [wrapW])

  // 가로로 돌리면 2쪽 펼침으로
  useEffect(() => {
    const mq = window.matchMedia('(orientation: landscape)')
    const on = () => mq.matches && setModeState(2)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])

  // 낮은 화면(휴대폰 가로)에서는 잠시 뒤 메뉴를 숨겨 책을 크게 (화면을 누르면 다시 보임)
  useEffect(() => {
    if (!album || help || window.innerHeight >= 520) return
    const t = setTimeout(() => setBars(false), 3500)
    return () => clearTimeout(t)
  }, [album, help])

  // 책 만들기 (1쪽/2쪽을 바꾸면 보던 쪽에서 다시 만든다)
  useEffect(() => {
    if (!album || !bookRef.current) return
    // PageFlip.destroy() 가 자기 요소를 DOM 에서 지우므로 매번 새 요소를 만든다
    bookRef.current.innerHTML = ''
    const host = document.createElement('div')
    bookRef.current.appendChild(host)
    imgsRef.current = []
    requested.current.clear()
    const nodes: HTMLElement[] = album.pages.map((p, i) => {
      const el = document.createElement('div')
      el.className = `page ${p.kind}`
      if (i === 0 || i === album.pages.length - 1) el.dataset.density = 'hard'
      const img = document.createElement('img')
      img.alt = ''
      img.draggable = false
      el.appendChild(img)
      imgsRef.current.push(img)
      for (const s of p.slots) {
        const b = document.createElement('button')
        b.className = 'slot'
        b.title = '사진 크게 보기'
        Object.assign(b.style, { left: `${s.x * 100}%`, top: `${s.y * 100}%`, width: `${s.w * 100}%`, height: `${s.h * 100}%` })
        b.addEventListener('click', (ev) => {
          ev.stopPropagation()
          const info = album.photos.find((ph) => ph.file === s.photo)
          setZoom({ paths: [`${base}/${s.photo}`], place: info?.place ?? null, when: info?.taken_at ?? '' })
        })
        el.appendChild(b)
      }
      host.appendChild(el)
      return el
    })
    const start = Math.min(pageRef.current, album.pages.length - 1)
    const pf = new PageFlip(host, {
      width: album.page_width / 4,
      height: album.page_height / 4,
      size: 'stretch',
      // 1쪽 보기: 항상 한 쪽씩 / 2쪽 보기: 휴대폰 세로에서도 책처럼 펼침
      usePortrait: mode === 1,
      minWidth: mode === 1 ? 100000 : 100,
      maxWidth: 2000,
      minHeight: 100,
      maxHeight: 2500,
      showCover: true,
      mobileScrollSupport: false,
      maxShadowOpacity: 0.35,
      flippingTime: 700,
      clickEventForward: true,
      disableFlipByClick: true, // 쪽을 누르면 메뉴 보이기/숨기기, 두 번 누르면 크게 보기
      swipeDistance: 30,
      startPage: start,
      showPageCorners: true,
    })
    pf.loadFromHTML(nodes)
    // 위 minWidth 는 1쪽/2쪽을 고르는 데만 쓴다. 라이브러리가 loadFromHTML 때 같은 값을 CSS 최소 폭으로도
    // 걸어 두므로 풀어 주고, 실제 크기는 자리에 맞춘다.
    host.style.minWidth = '0'
    host.style.minHeight = '0'
    pf.update()
    flipRef.current = pf
    pf.on('flip', (e) => {
      const i = e.data as number
      pageRef.current = i
      setPage(i)
      preloadAround(i)
      history.replaceState(
        null,
        '',
        sharedId ? `#/s/${encodeURIComponent(sharedId)}/${i}` : `#/album/${encodeURIComponent(album.id)}/${i}`,
      )
    })
    pf.on('changeOrientation', () => {
      requested.current.clear()
      preloadAround(pf.getCurrentPageIndex())
    })
    preloadAround(start)
    return () => {
      pf.destroy()
      flipRef.current = null
    }
  }, [album, mode, base, preloadAround, sharedId])

  /** 지금 화면에 보이는 쪽 (2쪽 보기면 펼친 두 쪽) */
  const visiblePages = useCallback((): number[] => {
    const n = album?.pages.length ?? 0
    if (!n) return [page]
    if (mode === 1 || page === 0) return [page]
    const left = page % 2 === 1 ? page : page - 1
    return [left, left + 1].filter((i) => i < n)
  }, [album, page, mode])

  const openPageZoom = useCallback(() => {
    if (!album) return
    const vis = visiblePages()
    setZoom({ paths: vis.map((i) => `${base}/${album.pages[i].file}`), place: null, when: '', pages: vis })
  }, [album, base, visiblePages])

  // 키보드
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (zoom || output || help) return
      if (e.key === 'ArrowRight' || e.key === 'PageDown') flipRef.current?.flipNext()
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') flipRef.current?.flipPrev()
      else if (e.key === 'Home') flipRef.current?.turnToPage(0)
      else if (e.key === 'Escape' && !document.fullscreenElement && !sharedId) location.hash = ''
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [zoom, output, help, sharedId])

  // 쪽 위에서 한 번 누르기(메뉴 보이기/숨기기) · 두 번 누르기(크게 보기)
  const tap = useRef<{ x: number; y: number; t: number; type: string } | null>(null)
  const lastTap = useRef(0)
  const single = useRef<number | undefined>(undefined)
  const onPointerDown = (e: React.PointerEvent) => {
    tap.current = { x: e.clientX, y: e.clientY, t: Date.now(), type: e.pointerType }
  }
  const onPointerUp = (e: React.PointerEvent) => {
    const d = tap.current
    tap.current = null
    if (!d || (e.target as HTMLElement).closest('button')) return
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 12 || Date.now() - d.t > 400) return // 밀기·끌기
    const now = Date.now()
    if (now - lastTap.current < 320) {
      clearTimeout(single.current)
      lastTap.current = 0
      openPageZoom()
      return
    }
    lastTap.current = now
    if (d.type === 'touch') single.current = window.setTimeout(() => setBars((b) => !b), 330)
  }

  const toggleFull = () => {
    if (document.fullscreenElement) document.exitFullscreen()
    else wrapRef.current?.requestFullscreen?.().catch(() => {})
  }

  const openOutput = (m: 'pdf' | 'print') => {
    setView(visiblePages())
    setOutput(m)
  }

  const closeHelp = () => {
    localStorage.setItem(HELP_KEY, '1')
    setHelp(false)
  }

  const vis = visiblePages()
  const atStart = vis[0] <= 0
  const atEnd = vis[vis.length - 1] >= total - 1

  return (
    <div className={`reader${bars ? '' : ' bars-off'}`} ref={wrapRef}>
      <header className="reader-bar">
        {sharedId ? (
          <span className="shared-mark dim">여행 사진책</span>
        ) : (
          <a className="btn ghost" href="#/">
            ← 서재
          </a>
        )}
        <div className="reader-title">
          <strong>{summary.title}</strong>
          <span className="dim">
            {pagesName(vis, total)} <span className="of">/ {total - 1}</span>
          </span>
        </div>
        <div className="head-actions">
          {shares && <ShareSwitch shares={shares} album={summary} compact />}
          <button className="btn ghost help-btn" onClick={() => setHelp(true)} title="보는 방법">
            ? <span className="lbl">도움말</span>
          </button>
          {canFullscreen && (
            <button className="btn ghost" onClick={toggleFull} title="전체 화면" aria-label="전체 화면">
              ⛶
            </button>
          )}
        </div>
      </header>
      {error && <p className="error pad">{error}</p>}
      {!album && !error && <p className="dim pad">사진책을 펼치는 중…</p>}

      <div className="stage" ref={stageRef}>
        <div
          className="book-wrap"
          style={wrapW ? { width: wrapW } : undefined}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
        >
          <div ref={bookRef} className="book" />
        </div>
        {album && (
          <>
            <button
              className={`turn prev${atStart ? ' off' : ''}`}
              onClick={() => flipRef.current?.flipPrev()}
              aria-label="이전 쪽으로 넘기기"
              title="이전 쪽"
            >
              <svg viewBox="0 0 24 24" width="55%" height="55%" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
            <button
              className={`turn next${atEnd ? ' off' : ''}${page === 0 ? ' hint' : ''}`}
              onClick={() => flipRef.current?.flipNext()}
              aria-label="다음 쪽으로 넘기기"
              title="다음 쪽"
            >
              <svg viewBox="0 0 24 24" width="55%" height="55%" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
          </>
        )}
      </div>

      {album && (
        <footer className="reader-foot">
          <div className="seek">
            <span className="seek-end">표지</span>
            <input
              type="range"
              min={0}
              max={total - 1}
              value={page}
              aria-label="쪽 이동"
              onChange={(e) => {
                const v = Number(e.target.value)
                pageRef.current = v
                setPage(v)
                flipRef.current?.turnToPage(v)
                preloadAround(v)
              }}
            />
            <span className="seek-end">{total - 1}</span>
          </div>
          <div className="tools">
            <div className="seg" role="group" aria-label="보는 방식">
              <button className={mode === 1 ? 'on' : ''} onClick={() => setMode(1)} aria-pressed={mode === 1}>
                <span className="ico one" aria-hidden />
                한 쪽씩 보기
              </button>
              <button className={mode === 2 ? 'on' : ''} onClick={() => setMode(2)} aria-pressed={mode === 2}>
                <span className="ico two" aria-hidden />
                두 쪽씩 모아 보기
              </button>
            </div>
            <button className="tool-btn" onClick={openPageZoom}>
              <span aria-hidden>🔍</span>
              크게 보기
            </button>
            {album.pdf && (
              <button className="tool-btn" onClick={() => openOutput('pdf')}>
                <span aria-hidden>⤓</span>
                PDF로 다운로드
              </button>
            )}
            <button className="tool-btn" onClick={() => openOutput('print')}>
              <span aria-hidden>🖨</span>
              인쇄
            </button>
          </div>
        </footer>
      )}

      {help && album && (
        <div className="out-backdrop" onClick={closeHelp}>
          <div className="out-dlg help" role="dialog" aria-label="보는 방법" onClick={(e) => e.stopPropagation()}>
            <h3>이렇게 보세요</h3>
            <ul>
              <li>
                <b>쪽 넘기기</b> — 책장을 옆으로 밀거나, 양옆의 <span className="key">‹</span> <span className="key">›</span>{' '}
                버튼을 누르세요. 아래 막대를 끌면 원하는 쪽으로 바로 갑니다.
              </li>
              <li>
                <b>크게 보기</b> — 쪽을 <b>두 번 톡톡</b> 누르거나 아래 <span className="key">🔍 크게 보기</span>를 누르세요. 두
                손가락으로 더 키울 수 있습니다.
              </li>
              <li>
                <b>사진 원본</b> — 사진을 한 번 누르면 원래 사진이 크게 열립니다.
              </li>
              <li>
                <b>보는 방식</b> — 아래 <span className="key">한 쪽씩 보기</span>는 한 쪽을 크게,{' '}
                <span className="key">두 쪽씩 모아 보기</span>는 책처럼 펼쳐 보여 줍니다. 휴대폰을 가로로 돌리면 두 쪽씩 모아
                보여 줍니다.
              </li>
              <li>
                <b>메뉴 숨기기</b> — 휴대폰에서는 화면을 한 번 누르면 위·아래 메뉴가 숨겨지고, 다시 누르면 나타납니다.
              </li>
              <li>
                <b>저장·인쇄</b> — <span className="key">⤓ PDF로 다운로드</span>, <span className="key">🖨 인쇄</span>에서 전체나
                원하는 쪽만 고를 수 있습니다.
              </li>
            </ul>
            <div className="out-actions">
              <button className="btn primary" onClick={closeHelp}>
                시작하기
              </button>
            </div>
          </div>
        </div>
      )}

      {output && album && (
        <OutputDialog mode={output} source={source} album={album} base={base} visible={view} onClose={() => setOutput(null)} />
      )}
      {zoom && (
        <Zoom
          source={source}
          paths={zoom.paths}
          place={zoom.place}
          when={zoom.when}
          caption={zoom.pages ? `${pagesName(zoom.pages, total)} · 두 손가락이나 두 번 톡톡으로 확대` : undefined}
          onSwipe={
            zoom.pages && album
              ? (dir) => {
                  // 크게 보기에서 옆으로 밀면 앞/뒤 쪽으로
                  const step = mode === 1 || zoom.pages![0] === 0 ? 1 : 2
                  let first = dir > 0 ? zoom.pages![zoom.pages!.length - 1] + 1 : zoom.pages![0] - step
                  if (first < 0 || first >= total) return
                  if (mode === 2 && first > 0 && first % 2 === 0) first -= 1
                  const next = mode === 1 || first === 0 ? [first] : [first, first + 1].filter((i) => i < total)
                  flipRef.current?.turnToPage(next[0])
                  pageRef.current = next[0]
                  setPage(next[0])
                  setZoom({ paths: next.map((i) => `${base}/${album.pages[i].file}`), place: null, when: '', pages: next })
                }
              : undefined
          }
          onClose={() => setZoom(null)}
        />
      )}
    </div>
  )
}
