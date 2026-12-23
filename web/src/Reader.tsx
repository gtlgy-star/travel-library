import { PageFlip } from 'page-flip'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Source } from './sources'
import type { Album, AlbumSummary, PageInfo } from './types'
import { OutputDialog } from './Output'
import { pagesName } from './range'
import { ShareSwitch, type Shares } from './Share'
import { Zoom } from './Zoom'

const PRELOAD_AHEAD = 4
const PRELOAD_BEHIND = 2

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
  const [zoom, setZoom] = useState<{ path: string; place: string | null; when: string } | null>(null)
  const [output, setOutput] = useState<'pdf' | 'print' | null>(null)
  const [view, setView] = useState<number[]>([0])
  const [portrait, setPortrait] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const bookRef = useRef<HTMLDivElement>(null)
  const flipRef = useRef<PageFlip | null>(null)
  const imgsRef = useRef<HTMLImageElement[]>([])
  const requested = useRef(new Set<number>())

  const base = summary.folder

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

  // 책 만들기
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
        b.title = '크게 보기'
        Object.assign(b.style, { left: `${s.x * 100}%`, top: `${s.y * 100}%`, width: `${s.w * 100}%`, height: `${s.h * 100}%` })
        b.addEventListener('click', (ev) => {
          ev.stopPropagation()
          const info = album.photos.find((ph) => ph.file === s.photo)
          setZoom({ path: `${base}/${s.photo}`, place: info?.place ?? null, when: info?.taken_at ?? '' })
        })
        el.appendChild(b)
      }
      host.appendChild(el)
      return el
    })
    const start = Math.min(startPage, album.pages.length - 1)
    const pf = new PageFlip(host, {
      width: album.page_width / 4,
      height: album.page_height / 4,
      size: 'stretch',
      minWidth: 300, // 컨테이너가 600px 보다 좁으면(휴대폰) 단면 보기
      maxWidth: 1400,
      minHeight: 375,
      maxHeight: 1750,
      showCover: true,
      usePortrait: true,
      mobileScrollSupport: false,
      maxShadowOpacity: 0.35,
      flippingTime: 700,
      clickEventForward: true,
      disableFlipByClick: false,
      swipeDistance: 30,
      startPage: start,
      showPageCorners: true,
    })
    pf.loadFromHTML(nodes)
    flipRef.current = pf
    pf.on('flip', (e) => {
      setPage(e.data)
      preloadAround(e.data)
      history.replaceState(
        null,
        '',
        sharedId ? `#/s/${encodeURIComponent(sharedId)}/${e.data}` : `#/album/${encodeURIComponent(album.id)}/${e.data}`,
      )
    })
    setPortrait(pf.getOrientation() === 'portrait')
    pf.on('changeOrientation', () => {
      setPortrait(pf.getOrientation() === 'portrait')
      requested.current.clear()
      preloadAround(pf.getCurrentPageIndex())
    })
    preloadAround(start)
    return () => {
      pf.destroy()
      flipRef.current = null
    }
    // startPage 는 처음 한 번만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [album])

  // 키보드
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (zoom || output) return
      if (e.key === 'ArrowRight' || e.key === 'PageDown') flipRef.current?.flipNext()
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') flipRef.current?.flipPrev()
      else if (e.key === 'Home') flipRef.current?.turnToPage(0)
      else if (e.key === 'Escape' && !document.fullscreenElement && !sharedId) location.hash = ''
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [zoom, output, sharedId])

  const toggleFull = () => {
    if (document.fullscreenElement) document.exitFullscreen()
    else wrapRef.current?.requestFullscreen?.().catch(() => {})
  }

  /** 지금 화면에 보이는 쪽 (펼침 보기면 2쪽) */
  const visiblePages = (): number[] => {
    const n = album?.pages.length ?? 0
    if (!n) return [page]
    if (portrait || page === 0) return [page]
    const left = page % 2 === 1 ? page : page - 1
    return [left, left + 1].filter((i) => i < n)
  }
  const openOutput = (m: 'pdf' | 'print') => {
    setView(visiblePages())
    setOutput(m)
  }

  const total = album?.pages.length ?? summary.page_count
  return (
    <div className="reader" ref={wrapRef}>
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
            {pagesName(visiblePages(), total)} <span className="of">/ {total - 1}</span>
          </span>
        </div>
        <div className="head-actions">
          {shares && <ShareSwitch shares={shares} album={summary} compact />}
          {album?.pdf && (
            <button className="btn ghost tool" onClick={() => openOutput('pdf')} title="PDF 저장">
              <span aria-hidden>⤓</span>
              <span className="lbl">PDF</span>
            </button>
          )}
          {album && (
            <button className="btn ghost tool" onClick={() => openOutput('print')} title="인쇄">
              <span aria-hidden>⎙</span>
              <span className="lbl">인쇄</span>
            </button>
          )}
          <button className="btn ghost" onClick={toggleFull} title="전체 화면">
            ⛶
          </button>
        </div>
      </header>
      {error && <p className="error pad">{error}</p>}
      {!album && !error && <p className="dim pad">사진책을 펼치는 중…</p>}
      <div className="stage">
        <button className="nav prev" onClick={() => flipRef.current?.flipPrev()} aria-label="이전 쪽">
          ‹
        </button>
        <div className="book-wrap">
          <div ref={bookRef} className="book" />
        </div>
        <button className="nav next" onClick={() => flipRef.current?.flipNext()} aria-label="다음 쪽">
          ›
        </button>
      </div>
      {output && album && (
        <OutputDialog mode={output} source={source} album={album} base={base} visible={view} onClose={() => setOutput(null)} />
      )}
      {zoom && <Zoom source={source} {...zoom} onClose={() => setZoom(null)} />}
    </div>
  )
}
