import { PageFlip } from 'page-flip'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Dialog } from './Dialog'
import { MusicButton, MusicNote } from './MusicButton'
import { OutputDialog } from './Output'
import { pagesName } from './range'
import type { ViewerProps } from './PhoneViewer'
import { ShareAlert, ShareSwitch } from './Share'
import type { Album, PageInfo } from './types'
import { BetaChip } from './About'
import { AutoButton } from './AutoButton'
import { useAutoPlay } from './autoplay'
import { BrandMark } from './BrandMark'
import { Icon } from './Icons'
import { useFull } from './useFull'
import { useMusic } from './useMusic'
import { usePinch } from './usePinch'
import { Zoom } from './Zoom'
import { pageView, photoView, type ZoomView } from './zoomItems'

const PRELOAD_AHEAD = 4
const PRELOAD_BEHIND = 2
const MODE_KEY = 'tpb.view.mode'
const HELP_KEY = 'tpb.help.v1'

type Mode = 1 | 2

function savedMode(): Mode {
  return localStorage.getItem(MODE_KEY) === '1' ? 1 : 2 // 처음엔 책처럼 두 쪽씩 모아 보기
}

export function Reader({ source, summary, startPage, loaded, shares, sharedId, back, video }: ViewerProps) {
  const [album, setAlbum] = useState<Album | null>(loaded ?? null)
  const firstPage = Math.min(startPage, Math.max(0, summary.page_count - 1)) // 없는 쪽 주소면 마지막 쪽
  const [error, setError] = useState<string | null>(null)
  const [page, setPage] = useState(firstPage)
  const [modeState, setModeState] = useState<Mode>(savedMode)
  const wrapRef = useRef<HTMLDivElement>(null)
  const { full, rot, enterFull, leaveFull } = useFull(wrapRef) // 전체 화면: 앨범과 넘김 버튼만
  const mode: Mode = full ? 2 : modeState
  const [bars, setBars] = useState(true)
  // 처음 온 사람: 짧은 안내('first'), 도움말 버튼: 전체 안내('full')
  const [help, setHelp] = useState<'first' | 'full' | null>(() => (localStorage.getItem(HELP_KEY) ? null : 'first'))
  const [zoom, setZoom] = useState<ZoomView | null>(null)
  const [output, setOutput] = useState<'pdf' | 'print' | null>(null)
  const [view, setView] = useState<number[]>([0])
  const [wrapW, setWrapW] = useState<number | null>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const bookRef = useRef<HTMLDivElement>(null)
  const flipRef = useRef<PageFlip | null>(null)
  const imgsRef = useRef<HTMLImageElement[]>([])
  const requested = useRef(new Set<number>())
  const pageRef = useRef(firstPage)
  const urls = useRef(new Map<number, string>()) // 받은 쪽 이미지 (책을 다시 만들어도 빈 종이가 보이지 않게)
  const sharped = useRef(new Set<number>()) // 키워 볼 때 큰 이미지로 바꾼 쪽
  const busyRef = useRef<() => boolean>(() => false) // 앨범을 키워 보는 중인지
  const [touch] = useState(() => window.matchMedia('(pointer: coarse)').matches) // 태블릿: 밀기를 직접 처리한다

  const base = summary.folder
  const music = useMusic(source, base, album, !!sharedId, video?.open)
  const total = album?.pages.length ?? summary.page_count

  const setMode = (m: Mode, remember = true) => {
    setModeState(m)
    if (remember) localStorage.setItem(MODE_KEY, String(m))
  }

  useEffect(() => {
    if (loaded) return
    source
      .json<Album>(`${base}/album.json`)
      .then(setAlbum)
      .catch(() => setError('앨범을 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.'))
  }, [source, base, loaded])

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
      const want = pick(p)
      const show = (u: string) => {
        urls.current.set(i, u)
        const now = imgsRef.current[i] // 받는 사이 책을 다시 만들었으면 새 쪽에
        if (now) now.src = u
      }
      // 작은 이미지를 먼저 보여 주고, 필요하면 큰 이미지로 교체
      source
        .image(`${base}/${p.small}`)
        .then((u) => {
          if (!urls.current.has(i)) show(u)
          if (want !== p.small) return source.image(`${base}/${want}`).then(show)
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
  }, [album, mode, full, rot])

  // 크기가 바뀌면 책도 다시 맞춘다 (page-flip 은 창 크기 변화만 감지하므로 알려 준다)
  useEffect(() => {
    if (wrapW) window.dispatchEvent(new Event('resize'))
  }, [wrapW])

  // 가로로 돌리면 2쪽 펼침으로
  useEffect(() => {
    if (full) return // 전체 화면이 돌린 것이면 끝낸 뒤 보던 방식으로 돌아간다
    const mq = window.matchMedia('(orientation: landscape)')
    const on = () => mq.matches && setModeState(2)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [full])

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
      const got = urls.current.get(i)
      if (got) img.src = got
      el.appendChild(img)
      imgsRef.current.push(img)
      for (const s of p.slots) {
        const b = document.createElement('button')
        b.className = 'slot'
        b.title = '사진 크게 보기'
        Object.assign(b.style, { left: `${s.x * 100}%`, top: `${s.y * 100}%`, width: `${s.w * 100}%`, height: `${s.h * 100}%` })
        b.addEventListener('click', (ev) => {
          ev.stopPropagation()
          if (swiped.current || busyRef.current()) return // 사진 위에서 밀어 넘겼거나 벌려서 보는 중
          const left = i % 2 === 1 ? i : i - 1
          setZoom(photoView(album, base, mode === 1 || i === 0 ? [i] : [left, left + 1].filter((k) => k < album.pages.length), s.photo))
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
      showPageCorners: !full && !touch,
      useMouseEvents: !full && !touch, // 손가락 밀기와 전체 화면은 onPointerUp 에서 직접 (천천히 밀거나 사진 위에서 밀어도 넘어가게)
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
        history.state,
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
  }, [album, mode, full, touch, base, preloadAround, sharedId])

  /** 지금 화면에 보이는 쪽 (2쪽 보기면 펼친 두 쪽) */
  const visiblePages = useCallback((): number[] => {
    const n = album?.pages.length ?? 0
    if (!n) return [page]
    if (mode === 1 || page === 0) return [page]
    const left = page % 2 === 1 ? page : page - 1
    return [left, left + 1].filter((i) => i < n)
  }, [album, page, mode])

  const closeZoom = useCallback(() => setZoom(null), [])

  // 태블릿: 펼친 앨범을 그 자리에서 키워 보기 (휴대폰과 같은 동작)
  const vis = visiblePages()
  const alone = mode === 2 && vis.length === 1 // 두 쪽 보기에서 표지·뒤표지가 홀로
  const { el: magEl, mag, flat, busy, zoomAt, bind } = usePinch({
    root: wrapRef,
    on: !!album && touch,
    rot,
    w: wrapW ? (alone ? wrapW / 2 : wrapW) : 0,
    h: wrapW && album ? ((wrapW / mode) * album.page_height) / album.page_width : 0,
    place: `${page} ${mode} ${full} ${rot} ${window.innerWidth > window.innerHeight}`,
    sharp: (s) => {
      if (!album || !wrapW || (wrapW / mode) * s * (window.devicePixelRatio || 1) <= 850) return
      for (const i of vis) {
        if (sharped.current.has(i)) continue
        sharped.current.add(i)
        source
          .image(`${base}/${album.pages[i].file}`)
          .then((u) => {
            urls.current.set(i, u)
            if (imgsRef.current[i]) imgsRef.current[i].src = u
          })
          .catch(() => sharped.current.delete(i))
      }
    },
  })
  useEffect(() => {
    busyRef.current = busy
  })

  const atStart = vis[0] <= 0
  const atEnd = vis[vis.length - 1] >= total - 1
  // 두 쪽 보기에서 표지·뒤표지가 홀로 보일 때는 가운데로
  const shift = alone ? (vis[0] === 0 ? '-25%' : vis[0] === total - 1 ? '25%' : '') : ''
  const auto = useAutoPlay({
    root: wrapRef,
    flip: flipRef,
    album,
    vis,
    atEnd,
    hold: mag || !!help || !!zoom || !!output,
    ready: (i) => !!imgsRef.current[i]?.src && imgsRef.current[i].complete && imgsRef.current[i].naturalWidth > 0,
    load: ensure,
  })
  const { turning } = auto

  // 키보드
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (zoom || document.querySelector('[aria-modal]')) return // 위에 창이 떠 있으면 그 창이 받는다
      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        if (!turning()) flipRef.current?.flipNext()
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') flipRef.current?.flipPrev()
      else if (e.key === 'Home') flipRef.current?.turnToPage(0)
      else if (e.key === 'Escape' && full) leaveFull()
      else if (e.key === 'Escape' && !document.fullscreenElement && back) location.hash = back.href
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [zoom, back, full, leaveFull, turning])

  // 쪽 위에서 한 번 누르기(메뉴 보이기/숨기기) · 두 번 누르기(태블릿은 그 자리에서 크게, PC 는 쪽 확대 화면)
  const tap = useRef<{ x: number; y: number; t: number; type: string } | null>(null)
  const lastTap = useRef(0)
  const single = useRef<number | undefined>(undefined)
  const swiped = useRef(false)
  const onPointerDown = (e: React.PointerEvent) => {
    swiped.current = false
    tap.current = e.isPrimary ? { x: e.clientX, y: e.clientY, t: Date.now(), type: e.pointerType } : null
  }
  const onPointerUp = (e: React.PointerEvent) => {
    const d = tap.current
    tap.current = null
    if (!d) return
    const el = e.target as HTMLElement
    const short = Math.hypot(e.clientX - d.x, e.clientY - d.y) <= 12 && Date.now() - d.t <= 400
    if (busy()) {
      // 키워 보는 중: 끌기는 옮기기일 뿐이고, 두 번 누르면 원래대로
      swiped.current = true
      if (!mag || !short) return
      const twice = Date.now() - lastTap.current < 320
      lastTap.current = twice ? 0 : Date.now()
      if (twice) flat()
      return
    }
    // 책이 직접 못 받는 밀기: 전체 화면, 그리고 사진(누르면 원본이 열리는 자리) 위에서 시작한 밀기
    if (full || touch || (d.type === 'touch' && el.closest('.slot'))) {
      const move = rot ? e.clientY - d.y : e.clientX - d.x // 돌린 화면에서 옆으로 밀기는 기기 기준 위아래
      if (Math.abs(move) > 30) {
        swiped.current = true
        if (move < 0) next()
        else flipRef.current?.flipPrev()
        return
      }
    }
    if (el.closest('button')) return
    if (!short) return // 밀기·끌기
    const now = Date.now()
    if (now - lastTap.current < 320) {
      clearTimeout(single.current)
      lastTap.current = 0
      if (touch) zoomAt({ x: e.clientX, y: e.clientY })
      else if (album) setZoom(pageView(album, base, visiblePages()))
      return
    }
    lastTap.current = now
    if (d.type === 'touch' && !full) single.current = window.setTimeout(() => setBars((b) => !b), 330)
  }

  const openOutput = (m: 'pdf' | 'print') => {
    setView(visiblePages())
    setOutput(m)
  }

  const closeHelp = () => {
    localStorage.setItem(HELP_KEY, '1')
    setHelp(null)
  }

  const pageLabel = total ? `${pagesName(vis, total)}` : ''
  const prev = () => flipRef.current?.flipPrev()
  const next = () => {
    if (!turning()) flipRef.current?.flipNext()
  }

  return (
    <div className={`reader${bars ? '' : ' bars-off'}${full ? ' im' : ''}${rot ? ' rot' : ''}${mag ? ' mag' : ''}`} ref={wrapRef} {...bind}>
      <header className="reader-bar">
        <div className="bar-back">
          {back ? (
            <a className="rbtn" href={back.href}>
              <Icon name="back" />
              {back.label}
            </a>
          ) : (
            <>
              <BrandMark />
              <BetaChip short />
            </>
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
          <MusicButton music={music} className="rbtn" />
          <button className="rbtn" onClick={() => setHelp('full')}>
            <Icon name="help" />
            도움말
          </button>
          <button className="rbtn full-btn" onClick={() => enterFull()} aria-label="전체 화면">
            <Icon name="full" />
            <span>전체 화면</span>
          </button>
        </div>
      </header>

      <div
        className="stage"
        ref={stageRef}
        style={wrapW ? ({ '--bw': `${shift && !full ? wrapW / 2 : wrapW}px` } as React.CSSProperties) : undefined}
      >
        {error && (
          <div className="reader-error" role="alert">
            <p>{error}</p>
            <button className="tool-btn" onClick={() => location.reload()}>
              다시 시도
            </button>
          </div>
        )}
        {!album && !error && <p className="dim pad">앨범을 펼치는 중…</p>}
        <div className="mag-box" ref={magEl}>
          <div
            className="book-wrap"
            style={wrapW ? { width: wrapW, transform: shift ? `translateX(${shift})` : undefined } : undefined}
            onPointerDown={onPointerDown}
            onPointerUp={onPointerUp}
          >
            <div ref={bookRef} className="book" />
          </div>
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
            <AutoButton auto={auto} className="side" />
          </>
        )}
        {full && <MusicButton music={music} className="pv-music" />}
        {full && (
          <button className="full-x" onClick={leaveFull} aria-label="화면 작게" title="화면 작게">
            <Icon name="shrink" />
          </button>
        )}
        {!bars && !full && (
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
          <AutoButton auto={auto} />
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
                한 쪽씩
              </button>
              <button className={mode === 2 ? 'on' : ''} onClick={() => setMode(2)} aria-pressed={mode === 2}>
                <Icon name="two" />
                두 쪽씩
              </button>
            </div>
            <button className="tool-btn" onClick={() => album && setZoom(photoView(album, base, visiblePages()))}>
              <Icon name="zoom" />
              확대
            </button>
            {video && (
              <button className="tool-btn" onClick={() => { auto.stop(); video.show() }}>
                <Icon name="film" />
                {video.label.includes('·') ? video.label : `${video.label} 보기`}
              </button>
            )}
            {album.pdf && (
              <button className="tool-btn" onClick={() => openOutput('pdf')}>
                <Icon name="download" />
                PDF로 저장
              </button>
            )}
            <button className="tool-btn" onClick={() => openOutput('print')}>
              <Icon name="print" />
              인쇄
            </button>
          </div>
        </footer>
      )}

      <MusicNote music={music} />
      {mag && (
        <button className="pv-flat" onClick={flat}>
          <Icon name="back" />
          앨범으로
        </button>
      )}

      {help && album && (
        <Dialog
          title="앨범 보는 방법"
          onClose={closeHelp}
          actions={
            <button className="btn primary" onClick={closeHelp}>
              {help === 'first' ? '앨범 보기' : '닫기'}
            </button>
          }
        >
          {help === 'first' ? (
            <ul className="help">
              <li>화살표를 누르거나 책장을 옆으로 밀면 넘어가요.</li>
              <li>
                사진을 누르거나 <span className="key">확대</span>를 누르면 사진을 한 장씩 크게 볼 수 있어요.
              </li>
            </ul>
          ) : (
            <ul className="help">
              <li>
                <b>쪽 넘기기</b> — 화살표를 누르거나 책장을 옆으로 밀어요. 아래 막대를 끌면 원하는 쪽으로 바로 가요.
              </li>
              <li>
                <b>자동 넘김</b> — 다음 화살표 아래의 <Icon name="play" />를 누르면 저절로 넘어가요. 넘기는 시간은 그때 나오는 막대에서 골라요. 다시 누르면 멈춰요.
              </li>
              <li>
                <b>확대</b> — <span className="key">확대</span>를 누르면 지금 펼친 쪽의 사진을 한 장씩 크게 보여 줘요.{' '}
                <span className="key">이전 사진</span> <span className="key">다음 사진</span>으로 옮기고, 사진을 바로 눌러도 돼요.
              </li>
              <li>
                <b>앨범으로 돌아오기</b> — 사진을 다 넘기거나 <span className="key">앨범으로</span>를 누르면 보던 쪽으로 와요.
              </li>
              {touch ? (
                <li>
                  <b>벌려서 크게</b> — 두 손가락으로 벌리면 앨범이 그대로 커지고, 한 손가락으로 끌어 움직여요. 오므리거나{' '}
                  <span className="key">앨범으로</span>를 누르면 돌아와요.
                </li>
              ) : (
                <li>
                  <b>작은 글자</b> — 사진이 아닌 곳을 두 번 누르면 쪽이 그대로 커져요. 마우스 휠로 더 키울 수 있어요.
                </li>
              )}
              <li>
                <b>보는 방식</b> — <span className="key">한 쪽씩</span>은 한 쪽을 크게, <span className="key">두 쪽씩</span>은 책처럼
                펼쳐 보여 줘요.
              </li>
              <li>
                <b>전체 화면</b> — <span className="key">전체 화면</span>을 누르면 앨범만 화면 가득 보여요. 돌아올 때는 오른쪽 위{' '}
                <Icon name="shrink" />를 눌러요.
              </li>
              {touch && (
                <li>
                  <b>메뉴 숨기기</b> — 사진이 아닌 곳을 한 번 누르면 메뉴가 숨고, <span className="key">메뉴 보기</span>를 누르면 다시
                  나와요.
                </li>
              )}
              <li>
                <b>저장·인쇄</b> — <span className="key">PDF로 저장</span>, <span className="key">인쇄</span>에서 전체나 원하는 쪽만 고를
                수 있어요.
              </li>
            </ul>
          )}
        </Dialog>
      )}

      {output && album && (
        <OutputDialog mode={output} source={source} album={album} base={base} visible={view} onClose={() => setOutput(null)} />
      )}
      {zoom && <Zoom source={source} view={zoom} rot={rot} onClose={closeZoom} />}
      <ShareAlert shares={shares} />
    </div>
  )
}
