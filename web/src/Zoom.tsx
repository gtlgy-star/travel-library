import { useCallback, useEffect, useRef, useState } from 'react'
import { Icon } from './Icons'
import { FLAT, MAX, between, keepIn, pinchTo, type Spot, type View } from './pinch'
import type { Source } from './sources'
import { useModal } from './useModal'
import type { ZoomView } from './zoomItems'

/**
 * 확대: 펼친 쪽의 사진을 한 장씩 크게. '이전 사진·다음 사진' 버튼이나 옆으로 밀기로 옮기고,
 * 마지막에서 더 넘기거나 '앨범으로'를 누르면 앨범으로 돌아간다.
 * 휠/두 손가락으로 더 크게, 끌어서 이동, 두 번 누르면 크게·원래대로. 커져 있는 동안에도 '앨범으로'는 아래에 남는다.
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
  const [t, setT] = useState<View>(FLAT)
  const viewRef = useRef<HTMLDivElement>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const lastTap = useRef(0)
  const down = useRef<{ x: number; y: number } | null>(null)
  const key = items[at].paths.join('|')
  const many = items.length > 1
  const atEnd = at === items.length - 1

  useEffect(() => {
    let live = true
    setUrls(null)
    setT(FLAT)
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

  const clamp = (s: number) => Math.min(MAX, Math.max(1, s))
  const put = (v: View): View => {
    const el = viewRef.current
    return v.s > 1 && el ? keepIn(v, el.clientWidth, el.clientHeight, el.clientWidth, el.clientHeight) : FLAT
  }
  // 화면에서 움직인 만큼을 사진 기준으로 (돌린 화면은 아래가 오른쪽)
  const turn = (dx: number, dy: number) => (rot ? { x: dy, y: -dx } : { x: dx, y: dy })
  /** 사진 자리 가운데에서 잰 거리 */
  const spot = (p: Spot) => {
    const r = viewRef.current!.getBoundingClientRect()
    return turn(p.x - (r.left + r.right) / 2, p.y - (r.top + r.bottom) / 2)
  }

  const onPointerDown = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    if (e.isPrimary) pointers.current.clear() // 놓친 손가락이 남아 있지 않게
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    down.current = pointers.current.size === 1 ? { x: e.clientX, y: e.clientY } : null
  }
  const onPointerMove = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId)
    if (!prev) return
    const before = [...pointers.current.values()]
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const pts = [...pointers.current.values()]
    if (pts.length === 2) {
      const a = between(before[0], before[1])
      const b = between(pts[0], pts[1])
      if (a.dist < 1) return
      const from = spot(a)
      const to = spot(b)
      setT((p) => put(pinchTo(p, clamp((p.s * b.dist) / a.dist), from, to)))
    } else if (pts.length === 1) {
      const m = turn(e.clientX - prev.x, e.clientY - prev.y)
      setT((p) => (p.s > 1 ? put({ ...p, x: p.x + m.x, y: p.y + m.y }) : p))
    }
  }
  const onPointerUp = (e: React.PointerEvent) => {
    const d = down.current
    down.current = null
    pointers.current.delete(e.pointerId)
    if (d && e.type === 'pointerup') {
      const m = turn(e.clientX - d.x, e.clientY - d.y)
      if (Math.hypot(m.x, m.y) < 12) {
        if (e.timeStamp - lastTap.current < 320) {
          lastTap.current = 0
          const at = spot({ x: e.clientX, y: e.clientY })
          setT((p) => (p.s > 1 ? FLAT : put(pinchTo(p, 2.5, at, at))))
          return
        }
        lastTap.current = e.timeStamp
      } else if (t.s <= 1.01 && Math.abs(m.x) > 40 && Math.abs(m.x) > Math.abs(m.y)) {
        go(m.x < 0 ? 1 : -1)
        return
      }
    }
    setT((p) => (p.s < 1.06 ? FLAT : p))
  }
  const onWheel = (e: React.WheelEvent) => {
    const k = Math.exp(-e.deltaY * 0.0015)
    const at = spot({ x: e.clientX, y: e.clientY })
    setT((p) => put(pinchTo(p, clamp(p.s * k), at, at)))
  }

  const big = t.s > 1.01
  return (
    <div className={`zoom${big ? ' big' : ''}`} role="dialog" aria-modal="true" aria-label="확대" tabIndex={-1} ref={box}>
      <div className="zoom-in">
        <button className="zoom-close" onClick={onClose}>
          <Icon name="back" />
          앨범으로
        </button>
        <div
          className="zoom-view"
          ref={viewRef}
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
          <button className="zoom-next" onClick={() => (big ? onClose() : go(1))}>
            {big || atEnd ? '앨범으로' : '다음 사진'}
            <Icon name="next" />
          </button>
        </div>
      </div>
    </div>
  )
}
