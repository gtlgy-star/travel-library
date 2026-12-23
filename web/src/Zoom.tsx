import { useEffect, useRef, useState } from 'react'
import type { Source } from './sources'

/**
 * 크게 보기: 사진 한 장 또는 쪽(1~2쪽). 휠/핀치 확대, 끌어서 이동, 두 번 탭으로 확대·원래대로.
 * 확대하지 않은 상태에서 옆으로 밀면 onSwipe(앞 -1 / 뒤 +1). 열 때만 큰 그림을 받는다.
 */
export function Zoom({
  source,
  paths,
  place,
  when,
  caption,
  onSwipe,
  onClose,
}: {
  source: Source
  paths: string[]
  place: string | null
  when: string
  caption?: string
  onSwipe?: (dir: 1 | -1) => void
  onClose: () => void
}) {
  const [urls, setUrls] = useState<string[] | null>(null)
  const [t, setT] = useState({ s: 1, x: 0, y: 0 })
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const last = useRef<{ dist: number; x: number; y: number } | null>(null)
  const lastTap = useRef(0)
  const down = useRef<{ x: number; y: number; t: number } | null>(null)
  const key = paths.join('|')

  useEffect(() => {
    let live = true
    setUrls(null)
    setT({ s: 1, x: 0, y: 0 })
    Promise.all(key.split('|').map((p) => source.image(p)))
      .then((u) => live && setUrls(u))
      .catch(() => live && setUrls([]))
    return () => {
      live = false
    }
  }, [source, key])

  useEffect(() => {
    const on = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [onClose])

  const clamp = (s: number) => Math.min(6, Math.max(1, s))

  const onPointerDown = (e: React.PointerEvent) => {
    ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    last.current = null
    down.current = pointers.current.size === 1 ? { x: e.clientX, y: e.clientY, t: Date.now() } : null
    const now = Date.now()
    if (now - lastTap.current < 300 && pointers.current.size === 1) {
      setT((p) => (p.s > 1 ? { s: 1, x: 0, y: 0 } : { s: 2.5, x: 0, y: 0 }))
    }
    lastTap.current = now
  }
  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return
    const prev = pointers.current.get(e.pointerId)!
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const pts = [...pointers.current.values()]
    if (pts.length === 2) {
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)
      const cx = (pts[0].x + pts[1].x) / 2
      const cy = (pts[0].y + pts[1].y) / 2
      if (last.current) {
        const k = dist / last.current.dist
        setT((p) => ({ s: clamp(p.s * k), x: p.x + cx - last.current!.x, y: p.y + cy - last.current!.y }))
      }
      last.current = { dist, x: cx, y: cy }
    } else if (pts.length === 1) {
      setT((p) => (p.s > 1 ? { ...p, x: p.x + e.clientX - prev.x, y: p.y + e.clientY - prev.y } : p))
    }
  }
  const onPointerUp = (e: React.PointerEvent) => {
    const d = down.current
    down.current = null
    if (d && onSwipe && t.s <= 1.01 && pointers.current.size === 1) {
      const dx = e.clientX - d.x
      if (Math.abs(dx) > 60 && Math.abs(e.clientY - d.y) < 80 && Date.now() - d.t < 600) onSwipe(dx < 0 ? 1 : -1)
    }
    pointers.current.delete(e.pointerId)
    last.current = null
    setT((p) => (p.s <= 1.01 ? { s: 1, x: 0, y: 0 } : p))
  }
  const onWheel = (e: React.WheelEvent) => {
    const k = Math.exp(-e.deltaY * 0.0015)
    setT((p) => {
      const s = clamp(p.s * k)
      return s === 1 ? { s: 1, x: 0, y: 0 } : { ...p, s }
    })
  }

  const label = caption ?? [place, when && when.slice(0, 16).replace('T', ' ')].filter(Boolean).join('  ·  ')
  const n = paths.length
  return (
    <div className="zoom" onClick={(e) => e.target === e.currentTarget && t.s === 1 && onClose()}>
      <button className="zoom-close" onClick={onClose} aria-label="닫기">
        ×
      </button>
      {!urls && <p className="dim">크게 보는 그림을 불러오는 중…</p>}
      {urls && urls.length > 0 && (
        <div
          className={`zoom-stage n${n}`}
          style={{ transform: `translate(${t.x}px, ${t.y}px) scale(${t.s})` }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onWheel={onWheel}
        >
          {urls.map((u, i) => (
            <img key={i} src={u} alt="" draggable={false} />
          ))}
        </div>
      )}
      {onSwipe && (
        <>
          <button className="zoom-nav prev" onClick={() => onSwipe(-1)} aria-label="앞 쪽">
            <svg viewBox="0 0 24 24" width="55%" height="55%" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
          <button className="zoom-nav next" onClick={() => onSwipe(1)} aria-label="뒤 쪽">
            <svg viewBox="0 0 24 24" width="55%" height="55%" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
        </>
      )}
      {label && <p className="zoom-caption">{label}</p>}
    </div>
  )
}
