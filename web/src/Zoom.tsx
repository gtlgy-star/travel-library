import { useCallback, useEffect, useRef, useState } from 'react'
import { Icon } from './Icons'
import type { Source } from './sources'
import { useModal } from './useModal'
import type { ZoomView } from './zoomItems'

/**
 * 확대: 펼친 쪽의 사진을 한 장씩 크게. '이전 사진·다음 사진' 버튼이나 옆으로 밀기로 옮기고,
 * 마지막에서 더 넘기거나 '앨범으로'를 누르면 앨범으로 돌아간다.
 * 휠/두 손가락으로 더 크게, 끌어서 이동, 두 번 누르면 크게·원래대로.
 */
export function Zoom({
  source,
  view,
  rot = false,
  onClose,
}: {
  source: Source
  view: ZoomView
  /** 앨범을 90도 돌려 놓은 전체 화면 안에서 열렸는지 (손가락 방향을 맞춘다) */
  rot?: boolean
  onClose: () => void
}) {
  const { items } = view
  const box = useModal(onClose)
  const [at, setAt] = useState(view.start)
  const [urls, setUrls] = useState<string[] | null>(null)
  const [t, setT] = useState({ s: 1, x: 0, y: 0 })
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const last = useRef<{ dist: number; x: number; y: number } | null>(null)
  const lastTap = useRef(0)
  const down = useRef<{ x: number; y: number } | null>(null)
  const key = items[at].paths.join('|')
  const many = items.length > 1
  const atEnd = at === items.length - 1

  useEffect(() => {
    let live = true
    setUrls(null)
    setT({ s: 1, x: 0, y: 0 })
    Promise.all(key.split('|').map((p) => source.image(p)))
      .then((u) => {
        if (!live) return
        setUrls(u)
        items[at + 1]?.paths.forEach((p) => source.image(p).catch(() => {})) // 다음 사진 미리 받기
      })
      .catch(() => live && setUrls([]))
    return () => {
      live = false
    }
  }, [source, key, items, at])

  const go = useCallback(
    (dir: 1 | -1) => {
      if (dir > 0 && at === items.length - 1) onClose()
      else setAt(Math.max(0, at + dir))
    },
    [at, items, onClose],
  )

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === 'PageDown') go(1)
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') go(-1)
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [go])

  const clamp = (s: number) => Math.min(6, Math.max(1, s))
  // 화면에서 움직인 만큼을 사진 기준으로 (돌린 화면은 아래가 오른쪽)
  const turn = (dx: number, dy: number) => (rot ? { x: dy, y: -dx } : { x: dx, y: dy })

  const onPointerDown = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    last.current = null
    down.current = pointers.current.size === 1 ? { x: e.clientX, y: e.clientY } : null
  }
  const onPointerMove = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId)
    if (!prev) return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const pts = [...pointers.current.values()]
    if (pts.length === 2) {
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)
      const cx = (pts[0].x + pts[1].x) / 2
      const cy = (pts[0].y + pts[1].y) / 2
      if (last.current) {
        const k = dist / last.current.dist
        const m = turn(cx - last.current.x, cy - last.current.y)
        setT((p) => ({ s: clamp(p.s * k), x: p.x + m.x, y: p.y + m.y }))
      }
      last.current = { dist, x: cx, y: cy }
    } else if (pts.length === 1) {
      const m = turn(e.clientX - prev.x, e.clientY - prev.y)
      setT((p) => (p.s > 1 ? { ...p, x: p.x + m.x, y: p.y + m.y } : p))
    }
  }
  const onPointerUp = (e: React.PointerEvent) => {
    const d = down.current
    down.current = null
    pointers.current.delete(e.pointerId)
    last.current = null
    if (d && e.type === 'pointerup') {
      const m = turn(e.clientX - d.x, e.clientY - d.y)
      if (Math.hypot(m.x, m.y) < 12) {
        if (e.timeStamp - lastTap.current < 320) {
          lastTap.current = 0
          setT((p) => (p.s > 1 ? { s: 1, x: 0, y: 0 } : { s: 2.5, x: 0, y: 0 }))
          return
        }
        lastTap.current = e.timeStamp
      } else if (t.s <= 1.01 && Math.abs(m.x) > 40 && Math.abs(m.x) > Math.abs(m.y)) {
        go(m.x < 0 ? 1 : -1)
        return
      }
    }
    setT((p) => (p.s <= 1.01 ? { s: 1, x: 0, y: 0 } : p))
  }
  const onWheel = (e: React.WheelEvent) => {
    const k = Math.exp(-e.deltaY * 0.0015)
    setT((p) => {
      const s = clamp(p.s * k)
      return s === 1 ? { s: 1, x: 0, y: 0 } : { ...p, s }
    })
  }

  return (
    <div className={`zoom${t.s > 1.01 ? ' big' : ''}`} role="dialog" aria-modal="true" aria-label="확대" tabIndex={-1} ref={box}>
      <div className="zoom-in">
        <button className="zoom-close" onClick={onClose}>
          <Icon name="back" />
          앨범으로
        </button>
        <div
          className="zoom-view"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onWheel={onWheel}
        >
          {!urls && <p>사진을 불러오는 중…</p>}
          {urls?.length === 0 && <p>사진을 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.</p>}
          {urls && urls.length > 0 && (
            <div className={`zoom-stage n${urls.length}`} style={{ transform: `translate(${t.x}px, ${t.y}px) scale(${t.s})` }}>
              {urls.map((u) => (
                <img key={u} src={u} alt="" draggable={false} />
              ))}
            </div>
          )}
        </div>
        <p className="zoom-caption">{items[at].caption}</p>
        {/* 한 장뿐이어도 '앨범으로'는 늘 같은 자리(아래 오른쪽)에 */}
        <div className="zoom-nav">
          {many && (
            <>
              <button onClick={() => go(-1)} disabled={at === 0}>
                <Icon name="prev" />
                이전 사진
              </button>
              <b aria-live="polite">
                {at + 1} / {items.length}
              </b>
            </>
          )}
          <button className="zoom-next" onClick={() => go(1)}>
            {atEnd ? '앨범으로' : '다음 사진'}
            <Icon name="next" />
          </button>
        </div>
      </div>
    </div>
  )
}
