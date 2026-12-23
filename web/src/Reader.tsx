import { PageFlip } from 'page-flip'
import { useCallback, useEffect, useRef, useState } from 'react'
import { OutputDialog } from './Output'
import { pagesName } from './range'
import { ShareSwitch, type Shares } from './Share'
import type { Source } from './sources'
import type { Album, AlbumSummary, PageInfo } from './types'
import { Icon } from './Icons'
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
  back,
}: {
  source: Source
  summary: AlbumSummary
  startPage: number
  /** 본인 서재: 공유 스위치 */
  shares?: Shares | null
  /** 공유 링크로 본 경우의 쪽 주소 앞부분 (예: '#/s/<폴더ID>'). 있으면 서재로 돌아가기 없음 */
  sharedId?: string
  /** 공유 묶음에서 연 경우: 목록으로 돌아가기 */
  back?: { href: string; label: string }
}) {
  const [album, setAlbum] = useState<Album | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [page, setPage] = useState(startPage)
  const [mode, setModeState] = useState<Mode>(savedMode)
  const [bars, setBars] = useState(true)
  const [landLock, setLandLock] = useState(false) // 가로로 보기 버튼으로 화면을 가로로 고정했는지
  const [rotateHint, setRotateHint] = useState(false) // 화면을 못 돌리는 기기(아이폰)에서 띄우는 안내
  // 처음 온 사람: 짧은 안내('first'), 도움말 버튼: 전체 안내('full')
  const [help, setHelp] = useState<'first' | 'full' | null>(() => (localStorage.getItem(HELP_KEY) ? null : 'first'))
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
      const cs = getComputedStyle(st)
      const w = st.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)
      const h = st.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)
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
        sharedId ? `${sharedId}/${i}` : `#/album/${encodeURIComponent(album.id)}/${i}`,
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
      else if (e.key === 'Escape' && !document.fullscreenElement && (back || !sharedId)) location.hash = back ? back.href : ''
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [zoom, output, help, sharedId, back])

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

  // 가로로 보기: 안드로이드 등은 전체 화면 + 가로 고정, 아이폰처럼 못 돌리면 돌려 달라고 안내
  const goLandscape = async () => {
    const so = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }
    try {
      if (!so?.lock) throw new Error('no lock')
      if (!document.fullscreenElement) await wrapRef.current?.requestFullscreen?.()
      await so.lock('landscape')
      setLandLock(true)
      setModeState(2)
    } catch {
      if (document.fullscreenElement && !landLock) document.exitFullscreen().catch(() => {})
      setRotateHint(true)
    }
  }
  const goPortrait = () => {
    try { screen.orientation?.unlock?.() } catch { /* 무시 */ }
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    setLandLock(false)
  }
  useEffect(() => {
    const onFs = () => { if (!document.fullscreenElement) setLandLock(false) }
    document.addEventListener('fullscreenchange', onFs)
    return () => document.removeEventListener('fullscreenchange', onFs)
  }, [])
  // 안내는 실제로 가로가 되거나 4초 지나면 닫는다
  useEffect(() => {
    if (!rotateHint) return
    const mq = window.matchMedia('(orientation: landscape)')
    const off = () => mq.matches && setRotateHint(false)
    mq.addEventListener('change', off)
    const t = setTimeout(() => setRotateHint(false), 4500)
    return () => { mq.removeEventListener('change', off); clearTimeout(t) }
  }, [rotateHint])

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
    setHelp(null)
  }

  const vis = visiblePages()
  const atStart = vis[0] <= 0
  const atEnd = vis[vis.length - 1] >= total - 1
  // 두 쪽 보기에서 표지·뒤표지가 홀로 보일 때는 가운데로
  const shift = mode === 2 && vis.length === 1 ? (vis[0] === 0 ? '-25%' : vis[0] === total - 1 ? '25%' : '') : ''
  const pageLabel = total ? `${pagesName(vis, total)}` : ''
  const prev = () => flipRef.current?.flipPrev()
  const next = () => flipRef.current?.flipNext()

  return (
    <div className={`reader${bars ? '' : ' bars-off'}`} ref={wrapRef}>
      <header className="reader-bar">
        <div className="bar-back">
          {back ? (
            <a className="rbtn" href={back.href}>
              <Icon name="back" />
              {back.label}
            </a>
          ) : sharedId ? (
            <span className="shared-mark">여행 사진책</span>
          ) : (
            <a className="rbtn" href="#/">
              <Icon name="back" />
              서재
            </a>
          )}
        </div>
        <div className="reader-title">
          <strong>{summary.title}</strong>
          <span>
            {pageLabel} <span className="of">/ {total - 1}쪽</span>
          </span>
        </div>
        <div className="bar-actions">
          {shares && <ShareSwitch shares={shares} album={summary} compact />}
          <button className="rbtn" onClick={() => setHelp('full')}>
            <Icon name="help" />
            도움말
          </button>
          {landLock ? (
            <button className="rbtn" onClick={goPortrait}>
              <Icon name="rotate" />
              세로로 보기
            </button>
          ) : (
            <button className="rbtn land-btn" onClick={goLandscape}>
              <Icon name="rotate" />
              가로로 보기
            </button>
          )}
          {canFullscreen && !landLock && (
            <button className="rbtn icon-only full-btn" onClick={toggleFull} title="전체 화면" aria-label="전체 화면">
              <Icon name="full" />
              <span className="lbl">전체 화면</span>
            </button>
          )}
        </div>
      </header>

      <div
        className="stage"
        ref={stageRef}
        style={wrapW ? ({ '--bw': `${shift ? wrapW / 2 : wrapW}px` } as React.CSSProperties) : undefined}
      >
        {error && <p className="error pad">{error}</p>}
        {!album && !error && <p className="dim pad">사진책을 펼치는 중…</p>}
        <div
          className="book-wrap"
          style={wrapW ? { width: wrapW, transform: shift ? `translateX(${shift})` : undefined } : undefined}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
        >
          <div ref={bookRef} className="book" />
        </div>
        {album && (
          <>
            <button className="turn prev" onClick={prev} disabled={atStart} aria-label="이전 쪽" title="이전 쪽">
              <Icon name="prev" />
            </button>
            <button
              className={`turn next${page === 0 ? ' hint' : ''}`}
              onClick={next}
              disabled={atEnd}
              aria-label="다음 쪽"
              title="다음 쪽"
            >
              <Icon name="next" />
            </button>
          </>
        )}
        {!bars && (
          <button className="menu-show" onClick={() => setBars(true)}>
            <Icon name="menu" />
            메뉴 보기
          </button>
        )}
      </div>

      {album && (
        <div className="turn-row">
          <button className="turn-big" onClick={prev} disabled={atStart}>
            <Icon name="prev" />
            이전 쪽
          </button>
          <button className={`turn-big${page === 0 ? ' hint' : ''}`} onClick={next} disabled={atEnd}>
            다음 쪽
            <Icon name="next" />
          </button>
        </div>
      )}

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
              aria-valuetext={pageLabel}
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
                <Icon name="one" />
                <span className="l-full">한 쪽씩 보기</span>
                <span className="l-short">한 쪽씩</span>
              </button>
              <button className={mode === 2 ? 'on' : ''} onClick={() => setMode(2)} aria-pressed={mode === 2}>
                <Icon name="two" />
                <span className="l-full">두 쪽씩 모아 보기</span>
                <span className="l-short">두 쪽씩</span>
              </button>
            </div>
            <button className="tool-btn" onClick={openPageZoom}>
              <Icon name="zoom" />
              크게 보기
            </button>
            {album.pdf && (
              <button className="tool-btn" onClick={() => openOutput('pdf')}>
                <Icon name="download" />
                PDF로 다운로드
              </button>
            )}
            <button className="tool-btn" onClick={() => openOutput('print')}>
              <Icon name="print" />
              인쇄
            </button>
          </div>
        </footer>
      )}

      {rotateHint && (
        <div className="rotate-hint" role="status" onClick={() => setRotateHint(false)}>
          <Icon name="rotate" />
          <strong>휴대폰을 옆으로 돌려 주세요</strong>
          <span>돌려도 그대로면 화면 회전 잠금을 꺼 주세요.</span>
        </div>
      )}

      {help === 'first' && album && (
        <div className="out-backdrop light" onClick={closeHelp}>
          <div className="out-dlg help first" role="dialog" aria-label="사진책 보기" onClick={(e) => e.stopPropagation()}>
            <div className="out-body">
              <h3>사진책 보기</h3>
              <p>
                <span className="key">다음 쪽 ›</span> 버튼을 누르거나 책장을 옆으로 밀면 넘어가요.
              </p>
              <p>
                더 크게 보려면 <span className="key">크게 보기</span>를 누르세요.
              </p>
            </div>
            <div className="out-actions">
              <button className="btn primary" onClick={closeHelp}>
                책 보기
              </button>
            </div>
          </div>
        </div>
      )}
      {help === 'full' && album && (
        <div className="out-backdrop" onClick={closeHelp}>
          <div className="out-dlg help" role="dialog" aria-label="도움말" onClick={(e) => e.stopPropagation()}>
            <div className="out-head">
              <h3>도움말</h3>
              <button className="out-x" onClick={closeHelp} aria-label="닫기">
                ×
              </button>
            </div>
            <div className="out-body">
              <ul>
                <li>
                  <b>쪽 넘기기</b> — <span className="key">다음 쪽 ›</span> 버튼을 누르거나 책장을 옆으로 밀어요.
                </li>
                <li>
                  <b>원하는 쪽으로</b> — 아래 막대를 끌면 바로 가요.
                </li>
                <li>
                  <b>크게 보기</b> — <span className="key">크게 보기</span>를 누르거나 쪽을 두 번 톡톡 눌러요. 두 손가락으로 벌리면
                  더 커져요.
                </li>
                <li>
                  <b>사진 원본</b> — 사진을 한 번 누르면 원래 사진이 열려요.
                </li>
                <li>
                  <b>보는 방식</b> — <span className="key">한 쪽씩 보기</span>는 한 쪽을 크게,{' '}
                  <span className="key">두 쪽씩 모아 보기</span>는 책처럼 펼쳐 보여 줘요.
                </li>
                <li>
                  <b>메뉴 숨기기</b> — 휴대폰에서 쪽을 한 번 누르면 메뉴가 숨고, <span className="key">메뉴 보기</span>를 누르면
                  다시 나와요.
                </li>
                <li>
                  <b>저장·인쇄</b> — <span className="key">PDF로 다운로드</span>, <span className="key">인쇄</span>에서 전체나
                  원하는 쪽만 고를 수 있어요.
                </li>
              </ul>
            </div>
            <div className="out-actions">
              <button className="btn primary" onClick={closeHelp}>
                닫기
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
          title={zoom.pages ? pagesName(zoom.pages, total) : undefined}
          caption={zoom.pages ? '두 손가락으로 벌리면 더 크게 볼 수 있어요.' : undefined}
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
