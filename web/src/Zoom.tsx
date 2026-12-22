import { useEffect, useRef, useState } from 'react'
import type { Source } from './sources'

/** 고해상도 사진 확대 보기: 휠/핀치 확대, 끌어서 이동, 두 번 탭으로 확대·원래대로. 열 때만 큰 사진을 받는다. */
export function Zoom({
  source,
  path,
  place,
  when,
  onClose,
}: {
  source: Source
  path: string
  place: string | null
  when: string
  onClose: () => void
}) {
  const [url, setUrl] = useState<string | null>(null)
  const [t, setT] = useState({ s: 1, x: 0, y: 0 })
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const last = useRef<{ dist: number; x: number; y: number } | null>(null)
  const lastTap = useRef(0)

  useEffect(() => {
    source.image(path).then(setUrl).catch(() => setUrl(null))
  }, [source, path])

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

  const label = [place, when && when.slice(0, 16).replace('T', ' ')].filter(Boolean).join('  ·  ')
  return (
    <div className="zoom" onClick={(e) => e.target === e.currentTarget && t.s === 1 && onClose()}>
      <button className="zoom-close" onClick={onClose} aria-label="닫기">
        ×
      </button>
      {!url && <p className="dim">고해상도 사진을 불러오는 중…</p>}
      {url && (
        <img
          src={url}
          alt=""
          draggable={false}
          style={{ transform: `translate(${t.x}px, ${t.y}px) scale(${t.s})` }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onWheel={onWheel}
        />
      )}
      {label && <p className="zoom-caption">{label}</p>}
    </div>
  )
}
