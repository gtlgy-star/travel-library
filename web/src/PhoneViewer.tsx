import { PageFlip } from 'page-flip'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { onBack } from './backstack'
import { BrandMark } from './BrandMark'
import { FullNote } from './FullNote'
import { Dialog } from './Dialog'
import { Icon } from './Icons'
import { OutputDialog } from './Output'
import './phone.css'
import { Reader } from './Reader'
import { ShareAlert, ShareSwitch, type Shares } from './Share'
import type { Source } from './sources'
import type { Album, AlbumSummary } from './types'
import { useFull } from './useFull'
import { useModal } from './useModal'
import { Zoom } from './Zoom'
import { FLAT, MAX, between, keepIn, pinchTo, type Spot, type View } from './pinch'
import { photoView, type ZoomView } from './zoomItems'

export interface ViewerProps {
  source: Source
  summary: AlbumSummary
  startPage: number
  /** 이미 받은 앨범 정보 (공유 링크는 여는 동안 한 번만 받는다) */
  loaded?: Album
  /** 공유 링크로 본 경우의 쪽 주소 앞부분 (예: '#/s/<폴더ID>'). 없으면 본인 서재에서 연 것 */
  sharedId?: string
  /** 본인 서재: 공유 스위치 */
  shares?: Shares | null
  /** 돌아갈 곳. 공유받은 앨범 한 권이면 없다 */
  back?: { href: string; label: string }
}

const TWO_KEY = 'memorium.phone.two'
const isPhone = () => window.matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) <= 600
const landscape = () => window.innerWidth > window.innerHeight
const iPhone = /iPhone|iPod/.test(navigator.userAgent)
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** 앨범 보기: 휴대폰은 전용 화면(관리자·공유받은 사람 같은 화면), PC·태블릿은 큰 화면용 */
export function AlbumViewer(props: ViewerProps) {
  const [phone] = useState(isPhone)
  return phone ? <PhoneViewer {...props} /> : <Reader {...props} />
}

function when(a: AlbumSummary) {
  const [y1, m1, d1] = a.start.split('-').map(Number)
  const [y2, m2, d2] = a.end.split('-').map(Number)
  if (a.id.endsWith('-collage')) return `${y1}년 ${m1}월`
  if (a.start === a.end) return `${y1}년 ${m1}월 ${d1}일`
  if (y1 === y2 && m1 === m2) return `${y1}년 ${m1}월 ${d1}–${d2}일`
  return `${y1}년 ${m1}월 ${d1}일 – ${y1 === y2 ? '' : `${y2}년 `}${m2}월 ${d2}일`
}

function PhoneViewer({ source, summary, startPage, loaded, sharedId, shares, back }: ViewerProps) {
  const [album, setAlbum] = useState<Album | null>(loaded ?? null)
  const firstPage = Math.min(startPage, Math.max(0, summary.page_count - 1)) // 없는 쪽 주소면 마지막 쪽
  const link = sharedId ?? `#/album/${encodeURIComponent(summary.id)}`
  const [error, setError] = useState<string | null>(null)
  const [page, setPage] = useState(firstPage)
  const [two, setTwo] = useState(() => localStorage.getItem(TWO_KEY) !== '0') // 두 쪽 보기가 기본
  const [wide, setWide] = useState(landscape) // 휴대폰을 가로로 든 상태
  const [bars, setBars] = useState(false) // 가로에서 '화면 작게'를 눌러 메뉴를 꺼낸 상태
  const [sheet, setSheet] = useState(false)
  const [help, setHelp] = useState(false)
  const [output, setOutput] = useState<'pdf' | 'print' | null>(null)
  const [zoom, setZoom] = useState<ZoomView | null>(null)
  // 펼치기 전 장면: 공유받은 사람이 표지부터 열 때만. ready → fly(책이 다가옴) → fade → 없음
  const [intro, setIntro] = useState<'ready' | 'fly' | 'fade' | null>(sharedId && firstPage === 0 ? 'ready' : null)
  const [fly, setFly] = useState('')
  const [cover, setCover] = useState<string | null>(null)
  const [geo, setGeo] = useState<{ pw: number; ph: number; dbl: boolean; side: number } | null>(null)

  const rootRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const bookRef = useRef<HTMLDivElement>(null)
  const standRef = useRef<HTMLButtonElement>(null)
  const flipRef = useRef<PageFlip | null>(null)
  const imgsRef = useRef<HTMLImageElement[]>([])
  const urls = useRef(new Map<number, string>()) // 받은 쪽 이미지 (책을 다시 만들어도 바로 보이게)
  const asked = useRef(new Set<string>())
  const pageRef = useRef(firstPage)
  const { full, rot, enterFull, leaveFull } = useFull(rootRef)

  const base = summary.folder
  const im = full || (wide && !bars) // 앨범과 넘김 버튼만
  const dbl = im || wide || two
  const total = album?.pages.length ?? summary.page_count
  const last = total - 1

  useLayoutEffect(() => {
    document.documentElement.dataset.mem = 'dark' // 화면 끝을 당겨도 흰 바탕이 보이지 않게
    return () => {
      delete document.documentElement.dataset.mem
    }
  }, [])

  useEffect(() => {
    if (loaded) return
    source
      .json<Album>(`${base}/album.json`)
      .then(setAlbum)
      .catch(() => setError('앨범을 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.'))
  }, [source, base, loaded])
  const coverFile = album?.pages[0]?.small
  useEffect(() => {
    if (!coverFile) return
    source.image(`${base}/${coverFile}`).then(setCover).catch(() => {}) // 표지를 못 받아도 펼칠 수는 있게
  }, [source, base, coverFile])

  useEffect(() => {
    const on = () => {
      const w = landscape()
      setWide(w)
      if (!w) setBars(false)
    }
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])

  // 아이폰은 웹에서 주소창을 숨길 수 없다: '홈 화면에 추가'하면 주소창 없이 열리게 한다 (공유받은 앨범만)
  useEffect(() => {
    if (!iPhone || !sharedId) return
    const add = Object.entries({
      'apple-mobile-web-app-capable': 'yes',
      'apple-mobile-web-app-status-bar-style': 'black-translucent',
      'apple-mobile-web-app-title': summary.title,
    }).map(([name, content]) => {
      const m = Object.assign(document.createElement('meta'), { name, content })
      document.head.appendChild(m)
      return m
    })
    return () => add.forEach((m) => m.remove())
  }, [sharedId, summary.title])

  // 책 크기: 남은 자리에 한 쪽(4:5) 또는 두 쪽을 꽉 차게
  useEffect(() => {
    const st = stageRef.current
    if (!st || !album) return
    const ratio = album.page_width / album.page_height
    let t = 0
    const fit = () => {
      const cs = getComputedStyle(st)
      const W = st.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)
      const H = st.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)
      const pw = Math.floor(Math.min(dbl ? W / 2 : W, H * ratio))
      if (pw < 40) return
      const side = Math.max(1, Math.round((st.clientWidth - pw * 2) / 2 - 52))
      const n = { pw, ph: Math.round(pw / ratio), dbl, side }
      setGeo((g) => (g && g.pw === n.pw && g.dbl === n.dbl && g.side === n.side ? g : n))
    }
    fit()
    const ro = new ResizeObserver(() => {
      clearTimeout(t)
      t = window.setTimeout(fit, 80)
    })
    ro.observe(st)
    return () => {
      clearTimeout(t)
      ro.disconnect()
    }
  }, [album, dbl, im, bars, rot])

  const show = useCallback((i: number, u: string) => {
    urls.current.set(i, u)
    const img = imgsRef.current[i]
    if (img) img.src = u
  }, [])

  /** i 쪽 이미지를 받는다: 작은 것 먼저, 화면이 더 촘촘하면 큰 것으로 바꾼다 */
  const ensure = useCallback(
    (i: number, pw: number) => {
      const p = album?.pages[i]
      if (!p) return
      const big = pw * (window.devicePixelRatio || 1) > 850
      const key = `${i}${big ? 'L' : 'S'}`
      if (asked.current.has(key) || asked.current.has(`${i}L`)) return
      asked.current.add(key)
      source
        .image(`${base}/${p.small}`)
        .then((u) => {
          if (!urls.current.has(i)) show(i, u)
          if (big) return source.image(`${base}/${p.file}`).then((b) => show(i, b))
        })
        .catch(() => asked.current.delete(key))
    },
    [album, base, source, show],
  )
  const around = useCallback(
    (i: number, pw: number) => {
      for (const k of [0, 1, 2, 3, -1, 4, -2]) ensure(i + k, pw)
    },
    [ensure],
  )

  // 책 만들기 (크기나 한 쪽/두 쪽이 바뀌면 보던 쪽에서 다시)
  useEffect(() => {
    const box = bookRef.current
    if (!album || !geo || !box) return
    box.innerHTML = ''
    const host = document.createElement('div')
    box.appendChild(host)
    const end = album.pages.length - 1
    imgsRef.current = []
    const nodes = album.pages.map((_, i) => {
      const el = document.createElement('div')
      el.className = 'page'
      el.dataset.i = String(i)
      if (i === 0 || i === end) el.dataset.density = 'hard'
      const img = document.createElement('img')
      img.alt = ''
      img.draggable = false
      const u = urls.current.get(i)
      if (u) img.src = u
      el.appendChild(img)
      imgsRef.current.push(img)
      host.appendChild(el)
      return el
    })
    const start = Math.min(pageRef.current, end)
    const pf = new PageFlip(host, {
      width: geo.pw,
      height: geo.ph,
      size: 'fixed',
      usePortrait: !geo.dbl,
      showCover: true,
      maxShadowOpacity: 0.35,
      flippingTime: 650,
      useMouseEvents: false, // 밀기는 아래에서 직접 (천천히 밀거나 사진 위에서 밀어도 넘어가게)
      mobileScrollSupport: false,
      startPage: start,
    })
    pf.loadFromHTML(nodes)
    flipRef.current = pf
    pf.on('flip', (e) => {
      const i = e.data
      pageRef.current = i
      setPage(i)
      around(i, geo.pw)
      history.replaceState(history.state, '', `${link}/${i}`)
    })
    around(start, geo.pw)
    return () => {
      pf.destroy()
      flipRef.current = null
    }
  }, [album, geo, around, link])

  const vis = (() => {
    if (!dbl || page === 0) return [page]
    const left = page % 2 === 1 ? page : page - 1
    return [left, left + 1].filter((i) => i < total)
  })()
  const atStart = vis[0] <= 0
  const atEnd = vis[vis.length - 1] >= last
  const label = vis.length === 1 && (atStart || atEnd) ? (atStart ? '표지' : '뒤표지') : `${vis.join('–')} / ${last}`
  // 두 쪽 보기에서 표지·뒤표지가 홀로 보일 때는 가운데로
  const shift = dbl && vis.length === 1 ? (atStart ? 'translateX(-25%)' : atEnd ? 'translateX(25%)' : undefined) : undefined
  const prev = () => flipRef.current?.flipPrev()
  const next = () => flipRef.current?.flipNext()

  const photoZoom = (from?: string) => album && setZoom(photoView(album, base, vis, from))
  const closeZoom = useCallback(() => setZoom(null), [])
  const jump = (i: number) => {
    pageRef.current = i
    setPage(i)
    flipRef.current?.turnToPage(i)
    if (geo) around(i, geo.pw)
    history.replaceState(history.state, '', `${link}/${i}`)
  }
  const toggleTwo = () => {
    localStorage.setItem(TWO_KEY, two ? '0' : '1')
    setTwo(!two)
  }

  /** 화면 작게: 전체 화면을 끝내고, 휴대폰을 가로로 든 채라면 메뉴가 있는 화면으로 */
  const smaller = () => {
    leaveFull()
    setBars(true)
  }
  const larger = () => {
    setBars(false)
    enterFull()
  }
  // 휴대폰을 직접 가로로 돌리면 주소창이 남는다. 브라우저는 누를 때만 숨겨 주므로 처음 누를 때 함께 숨긴다
  const hid = useRef(false)
  useEffect(() => {
    if (!wide) hid.current = false
  }, [wide])
  const hideBrowserBars = (e: React.MouseEvent) => {
    if (!im || full || hid.current || !document.fullscreenEnabled || (e.target as HTMLElement).closest('.pv-x, .pv-intro')) return
    hid.current = true
    enterFull()
  }

  // 펼친 앨범을 그 자리에서 키워 보기: 두 손가락으로 벌리고 오므리기, 한 손가락으로 옮기기.
  // 움직일 때마다 화면 전체를 다시 그리지 않도록 크기는 magRef 에 바로 적고, 커졌는지만 mag 로 알린다
  const magRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<View>(FLAT)
  const [mag, setMag] = useState(false)
  const fingers = useRef(new Map<number, Spot>())
  const pinched = useRef(false) // 두 손가락을 쓴 뒤 손을 모두 뗄 때까지: 넘기기·누르기로 치지 않는다
  /** 기기 화면의 움직임을 앨범 기준으로 (돌린 화면은 기기의 아래쪽이 앨범의 오른쪽) */
  const turn = (x: number, y: number): Spot => (rot ? { x: y, y: -x } : { x, y })
  const setView = (v: View, smooth?: boolean) => {
    const el = magRef.current
    const root = rootRef.current
    if (!el || !root || !geo) return
    if (v.s > 1) {
      const a = el.getBoundingClientRect()
      const b = root.getBoundingClientRect()
      const now = viewRef.current
      const c = turn((b.left + b.right - a.left - a.right) / 2, (b.top + b.bottom - a.top - a.bottom) / 2)
      v = keepIn(v, geo.pw * vis.length, geo.ph, root.clientWidth, root.clientHeight, c.x + now.x, c.y + now.y)
    } else v = FLAT
    viewRef.current = v
    el.style.transition = smooth ? 'transform .22s ease-out' : 'none'
    el.style.transform = v.s > 1 ? `translate(${v.x}px, ${v.y}px) scale(${v.s})` : ''
    setMag(v.s > 1)
  }
  /** 손가락 자리를 앨범 가운데에서 잰 거리로 */
  const spot = (p: Spot): Spot => {
    const a = magRef.current!.getBoundingClientRect()
    const q = turn(p.x - (a.left + a.right) / 2, p.y - (a.top + a.bottom) / 2)
    return { x: q.x + viewRef.current.x, y: q.y + viewRef.current.y }
  }
  const flat = () => setView(FLAT, true)
  /** 커진 채로 멈추면 큰 이미지로 바꿔 또렷하게 */
  const sharpen = () => geo && vis.forEach((i) => ensure(i, geo.pw * viewRef.current.s))
  const flatRef = useRef(flat)
  useEffect(() => {
    flatRef.current = flat
  })
  useEffect(() => (mag ? onBack(() => flatRef.current()) : undefined), [mag])
  useEffect(() => flatRef.current(), [geo, page]) // 화면을 돌리거나 쪽이 바뀌면 원래대로

  const offBook = (e: React.SyntheticEvent) =>
    !!(e.target as HTMLElement).closest('button, a, input, .out-backdrop, .pv-sheet, .zoom, .pv-intro, .alert')
  const onFinger = (e: React.PointerEvent) => {
    if (offBook(e) || !album || intro) return
    if (e.isPrimary) fingers.current.clear()
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (fingers.current.size > 1) {
      pinched.current = true
      down.current = null
    } else pinched.current = false
  }
  const onDrag = (e: React.PointerEvent) => {
    const was = fingers.current.get(e.pointerId)
    if (!was) return
    const before = [...fingers.current.values()]
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const after = [...fingers.current.values()]
    const v = viewRef.current
    if (after.length === 2) {
      const a = between(before[0], before[1])
      const b = between(after[0], after[1])
      if (a.dist < 1) return
      setView(pinchTo(v, Math.min(MAX, Math.max(1, (v.s * b.dist) / a.dist)), spot(a), spot(b)))
    } else if (after.length === 1 && v.s > 1) {
      const m = turn(e.clientX - was.x, e.clientY - was.y)
      setView({ s: v.s, x: v.x + m.x, y: v.y + m.y })
    }
  }
  const onLift = (e: React.PointerEvent) => {
    if (!fingers.current.delete(e.pointerId)) return
    if (viewRef.current.s <= 1) return
    if (viewRef.current.s < 1.06) flat() // 거의 원래 크기면 앨범으로
    else sharpen()
  }

  // 밀기 = 넘기기, 사진 누르기 = 그 사진부터 확대, 두 번 누르기 = 그 자리에서 크게 (다시 두 번 누르면 원래대로)
  const down = useRef<{ x: number; y: number } | null>(null)
  const lastTap = useRef(0)
  const moved = useRef(false)
  const onDown = (e: React.PointerEvent) => {
    moved.current = false
    down.current = (e.target as HTMLElement).closest('button') || !e.isPrimary ? null : { x: e.clientX, y: e.clientY }
  }
  const onUp = (e: React.PointerEvent) => {
    const d = down.current
    down.current = null
    if (!d) return
    const move = rot ? e.clientY - d.y : e.clientX - d.x // 돌린 화면에서 옆으로 밀기는 기기 기준 위아래
    moved.current = Math.hypot(e.clientX - d.x, e.clientY - d.y) > 12
    if (mag || pinched.current) return
    if (Math.abs(move) > 30) {
      if (move < 0) next()
      else prev()
    }
  }
  // 누르기는 click 에서: 손을 뗄 때 바로 창을 열면 뒤따르는 click 이 그 창을 닫아 버린다
  const onTap = (e: React.MouseEvent) => {
    if (moved.current || pinched.current || !album || (e.target as HTMLElement).closest('button')) return
    const twice = e.timeStamp - lastTap.current < 320
    lastTap.current = twice ? 0 : e.timeStamp
    if (mag) {
      if (twice) flat()
      return
    }
    const el = (e.target as HTMLElement).closest<HTMLElement>('.page')
    if (el) {
      const r = el.getBoundingClientRect()
      // 돌린 화면은 기기의 아래쪽이 앨범의 오른쪽
      const x = rot ? (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width
      const y = rot ? (r.right - e.clientX) / r.width : (e.clientY - r.top) / r.height
      const s = album.pages[Number(el.dataset.i)].slots.find((q) => x >= q.x && x <= q.x + q.w && y >= q.y && y <= q.y + q.h)
      if (s) {
        photoZoom(s.photo)
        return
      }
    }
    if (twice) {
      const p = spot({ x: e.clientX, y: e.clientY })
      setView(pinchTo(FLAT, 2.4, p, p), true)
      sharpen()
    }
  }

  /** 앨범 펼치기: 책이 앞으로 다가와 뷰어의 표지 자리에 놓이고, 첫 장이 넘어간다 */
  const open = async () => {
    const a = standRef.current?.getBoundingClientRect()
    const b = bookRef.current?.getBoundingClientRect()
    if (intro !== 'ready' || !a || !b || !geo) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setIntro(null)
      return
    }
    const x = b.left + b.width / 2 - (a.left + a.width / 2)
    setFly(`translate(${x}px, ${b.bottom - a.bottom}px) scale(${geo.pw / a.width})`)
    setIntro('fly')
    await wait(620)
    setIntro('fade')
    await wait(980)
    setIntro(null)
    if (pageRef.current === 0) flipRef.current?.flipNext()
  }

  const cls = `pv${mag ? ' mag' : ''}${im ? ' im' : wide ? ' wide' : ''}${rot ? ' rot' : ''}${page === 0 ? ' at-cover' : ''}`
  return (
    <div className={cls} ref={rootRef} onClickCapture={hideBrowserBars} onPointerDown={onFinger} onPointerMove={onDrag} onPointerUp={onLift} onPointerCancel={onLift}>
      <header className="pv-top">
        {back && (
          <a className="pv-back" href={back.href}>
            <Icon name="back" />
            {back.label}
          </a>
        )}
        <BrandMark />
        <h1>{summary.title}</h1>
        <p>{when(summary)}</p>
      </header>

      <div className="pv-stage" ref={stageRef} onPointerDown={onDown} onPointerUp={onUp} onClick={onTap}>
        {error && (
          <div className="pv-error" role="alert">
            <p>{error}</p>
            <button onClick={() => location.reload()}>다시 시도</button>
          </div>
        )}
        <div className="pv-mag" ref={magRef}>
          <div className="pv-book" style={{ width: geo ? geo.pw * (geo.dbl ? 2 : 1) : undefined, height: geo?.ph, transform: shift }}>
            <span className="pv-halo" />
            <div ref={bookRef} />
          </div>
        </div>
        {album && geo && !im && (
          <button
            className="pv-full"
            style={{ right: `calc(50% - ${geo.pw * (geo.dbl ? 1 : 0.5)}px - 6px)`, bottom: `calc(50% + ${geo.ph / 2}px + var(--drop))` }}
            onClick={larger}
            aria-label="가로로 크게"
          >
            <Icon name="expand" />
          </button>
        )}
        {im && album && (
          <>
            <button className="pv-side" style={{ left: geo?.side }} onClick={prev} disabled={atStart} aria-label="이전 쪽">
              <Icon name="prev" />
            </button>
            <button className="pv-side" style={{ right: geo?.side }} onClick={next} disabled={atEnd} aria-label="다음 쪽">
              <Icon name="next" />
            </button>
          </>
        )}
      </div>

      <div className="pv-nav">
        <button onClick={prev} disabled={!album || atStart} aria-label="이전 쪽">
          <Icon name="prev" />
        </button>
        <div>
          <b>{label}</b>
          <input
            type="range"
            min={0}
            max={last}
            value={page}
            aria-label="쪽 이동"
            aria-valuetext={label}
            onChange={(e) => jump(Number(e.target.value))}
          />
        </div>
        <button onClick={next} disabled={!album || atEnd} aria-label="다음 쪽">
          <Icon name="next" />
        </button>
      </div>

      <footer className="pv-foot">
        <button onClick={toggleTwo}>
          <Icon name={two ? 'one' : 'two'} />
          {two ? '한 쪽 보기' : '두 쪽 보기'}
        </button>
        <button onClick={() => photoZoom()} disabled={!album}>
          <Icon name="zoom" />
          확대
        </button>
        <button onClick={() => setSheet(true)} disabled={!album}>
          <Icon name="more" />
          더보기
        </button>
      </footer>

      {mag && (
        <button className="pv-flat" onClick={flat}>
          <Icon name="back" />
          앨범으로
        </button>
      )}
      <FullNote host={rootRef} blank={geo && im ? geo.side + 52 : 0} />
      {im && !intro && (
        <button className="pv-x" onClick={smaller} aria-label="화면 작게">
          <Icon name="shrink" />
        </button>
      )}

      {sheet && album && (
        <Sheet onClose={() => setSheet(false)}>
          {shares && (
            <div className="pv-share">
              <Icon name="share" />
              <span>이 앨범 공유</span>
              <ShareSwitch shares={shares} album={summary} compact />
            </div>
          )}
          {album.pdf && (
            <button onClick={() => setOutput('pdf')}>
              <Icon name="download" />
              <span>
                PDF로 저장<small>앨범 전체나 원하는 쪽만</small>
              </span>
            </button>
          )}
          <button onClick={() => setOutput('print')}>
            <Icon name="print" />
            <span>인쇄</span>
          </button>
          <button onClick={() => setHelp(true)}>
            <Icon name="help" />
            <span>보는 방법</span>
          </button>
        </Sheet>
      )}

      {help && (
        <Dialog
          title="보는 방법"
          onClose={() => setHelp(false)}
          actions={
            <button className="btn primary" onClick={() => setHelp(false)}>
              닫기
            </button>
          }
        >
          <ul className="help">
            <li>
              <b>쪽 넘기기</b> — 화살표를 누르거나 앨범을 옆으로 밀어요. 가운데 막대를 끌면 원하는 쪽으로 바로 가요.
            </li>
            <li>
              <b>가로로 크게</b> — 앨범 오른쪽 위 <Icon name="expand" />를 누르거나 휴대폰을 옆으로 돌려요. 돌아올 때는 오른쪽 위{' '}
              <Icon name="shrink" />를 눌러요.
            </li>
            <li>
              <b>확대</b> — <span className="key">확대</span>를 누르면 지금 펼친 쪽의 사진을 한 장씩 크게 보여 줘요.{' '}
              <span className="key">이전 사진</span> <span className="key">다음 사진</span>으로 옮기고, 사진을 바로 눌러도 돼요.
            </li>
            <li>
              <b>앨범으로 돌아오기</b> — 사진을 다 넘기거나 <span className="key">앨범으로</span>를 누르면 보던 쪽으로 와요.
            </li>
            <li>
              <b>벌려서 크게</b> — 두 손가락으로 벌리면 앨범이 그대로 커지고, 한 손가락으로 끌어 움직여요. 오므리거나{' '}
              <span className="key">앨범으로</span>를 누르면 돌아와요.
            </li>
            {iPhone && sharedId && (
              <li>
                <b>주소창 없이 보기</b> — 사파리의 공유 버튼에서 <span className="key">홈 화면에 추가</span>를 누르고, 홈 화면에 생긴
                아이콘으로 열어요.
              </li>
            )}
          </ul>
        </Dialog>
      )}
      {output && album && (
        <OutputDialog mode={output} source={source} album={album} base={base} visible={vis} onClose={() => setOutput(null)} />
      )}
      {zoom && <Zoom source={source} view={zoom} rot={rot} onClose={closeZoom} />}
      <ShareAlert shares={shares} />

      {intro && (
        <div className={`pv-intro ${intro}`} style={{ '--fly': fly } as CSSProperties}>
          <div className="pv-intro-top">
            {back && (
              <a className="pv-back" href={back.href}>
                <Icon name="back" />
                {back.label}
              </a>
            )}
            <BrandMark slogan />
          </div>
          <div className="pv-scene">
            <span className="pv-beam" />
            <span className="pv-pool" />
            <div className="pv-stand">
              <span className="pv-ground" />
              <span className="pv-leg wood" />
              <span className="pv-leg r wood" />
              <span className="pv-back-board wood" />
              <button className="pv-cover" ref={standRef} onClick={open} aria-label="앨범 펼치기" tabIndex={-1}>
                <span>{cover && <img src={cover} alt="" draggable={false} />}</span>
              </button>
              <span className="pv-ledge" />
            </div>
          </div>
          <div className="pv-intro-text">
            <h1>{summary.title}</h1>
            <p>{when(summary)}</p>
            <button onClick={open} disabled={!geo}>
              앨범 펼치기
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

/** 아래에서 올라오는 메뉴. 바깥이나 닫기를 누르면, 또는 메뉴를 고르면 닫힌다 */
function Sheet({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const box = useModal(onClose)
  return (
    <div className="pv-sheet" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="더보기" tabIndex={-1} ref={box}>
        {children}
        <button className="pv-sheet-x">닫기</button>
      </div>
    </div>
  )
}
