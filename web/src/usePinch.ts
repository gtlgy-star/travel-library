import { useEffect, useRef, useState, type PointerEvent, type RefObject, type SyntheticEvent } from 'react'
import { onBack } from './backstack'
import { FLAT, MAX, between, keepIn, pinchTo, type Spot, type View } from './pinch'

/**
 * 앨범을 보는 동안에는 브라우저가 화면 전체를 벌려 키우지 못하게 한다 (앨범만 키운다).
 * 서재에서 화면을 키운 채 들어와도 제 크기로 돌려놓는다. 그러지 않으면 앨범 안에서는 다시 줄일 수 없다.
 */
export function useOwnPinch() {
  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name=viewport]')
    const old = meta?.content
    if (meta && old) meta.content = `${old}, maximum-scale=1`
    const two = (e: TouchEvent) => {
      if (e.touches.length > 1 && e.cancelable) e.preventDefault()
    }
    const no = (e: Event) => e.preventDefault() // 사파리의 화면 확대
    const opt = { passive: false } as const
    document.addEventListener('touchstart', two, opt)
    document.addEventListener('touchmove', two, opt)
    document.addEventListener('gesturestart', no, opt)
    return () => {
      if (meta && old) meta.content = old
      document.removeEventListener('touchstart', two)
      document.removeEventListener('touchmove', two)
      document.removeEventListener('gesturestart', no)
    }
  }, [])
}

/** 앨범 위에 떠 있어 앨범 동작에서 빼는 것 */
const OFF = 'a, input, .pv-flat, .out-backdrop, .pv-sheet, .zoom, .pv-intro, .alert'

/**
 * 펼친 앨범을 그 자리에서 키워 보기 (휴대폰·태블릿 공통): 두 손가락으로 벌리고 오므리기, 한 손가락으로 옮기기.
 * 움직일 때마다 화면 전체를 다시 그리지 않도록 크기는 요소에 바로 적고, 커졌는지만 mag 로 알린다.
 */
export function usePinch(o: {
  root: RefObject<HTMLElement | null>
  on: boolean
  /** 앨범을 90도 돌려 놓은 전체 화면인지 */
  rot: boolean
  /** 화면에 보이는 앨범 크기 */
  w: number
  h: number
  /** 이 값이 바뀌면(쪽 넘김·화면 돌림) 원래 크기로 */
  place: string
  /** 커진 채로 멈췄을 때: 큰 이미지로 바꿔 또렷하게 */
  sharp: (s: number) => void
}) {
  const { root, on, rot, w, h, place, sharp } = o
  const el = useRef<HTMLDivElement>(null)
  const view = useRef<View>(FLAT)
  const [mag, setMag] = useState(false)
  const [kept, setKept] = useState(false) // 손을 뗀 뒤에도 커져 있는지 (이때부터 뒤로 가기가 확대를 닫는다)
  const fingers = useRef(new Map<number, Spot>())
  const pinched = useRef(false) // 두 손가락을 쓴 뒤 손을 모두 뗄 때까지: 넘기기·누르기로 치지 않는다

  /** 기기 화면의 움직임을 앨범 기준으로 (돌린 화면은 기기의 아래쪽이 앨범의 오른쪽) */
  const turn = (x: number, y: number): Spot => (rot ? { x: y, y: -x } : { x, y })
  /** 기기 화면의 한 점을, 키우기 전 앨범의 가운데에서 잰 거리로 */
  const spot = (p: Spot): Spot => {
    const a = el.current!.getBoundingClientRect()
    const now = new DOMMatrix(getComputedStyle(el.current!).transform) // 움직이는 중일 수도 있어 화면에 보이는 값으로
    const q = turn(p.x - (a.left + a.right) / 2, p.y - (a.top + a.bottom) / 2)
    return { x: q.x + now.e, y: q.y + now.f }
  }
  const set = (v: View, smooth?: boolean) => {
    const box = el.current
    if (!box || !root.current || !w) return
    if (v.s > 1) {
      const b = root.current.getBoundingClientRect()
      const c = spot({ x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2 })
      v = keepIn(v, w, h, root.current.clientWidth, root.current.clientHeight, c.x, c.y)
    } else v = FLAT
    view.current = v
    box.style.transition = smooth ? 'transform .22s ease-out' : 'none'
    box.style.transform = v.s > 1 ? `translate(${v.x}px, ${v.y}px) scale(${v.s})` : ''
    setMag(v.s > 1)
    if (v.s <= 1) setKept(false)
  }
  const flat = () => set(FLAT, true)
  const keep = () => {
    setKept(true)
    sharp(view.current.s)
  }

  const live = useRef({ set, flat })
  useEffect(() => {
    live.current = { set, flat }
  })
  useEffect(() => (kept ? onBack(() => live.current.flat()) : undefined), [kept])
  useEffect(() => {
    if (view.current.s > 1) live.current.flat()
  }, [place])
  // 주소창이 숨는 것처럼 앨범 크기만 조금 바뀌면 보던 곳을 그대로
  const was = useRef(w)
  useEffect(() => {
    const k = was.current ? w / was.current : 1
    was.current = w
    const v = view.current
    if (v.s > 1) live.current.set({ s: v.s, x: v.x * k, y: v.y * k })
  }, [w, h])

  const off = (e: SyntheticEvent) => !on || !!(e.target as HTMLElement).closest(OFF)
  const lift = (e: PointerEvent) => {
    if (!fingers.current.delete(e.pointerId)) return
    if (!fingers.current.size && el.current) el.current.style.willChange = ''
    if (view.current.s <= 1) return
    if (view.current.s < 1.06) flat() // 거의 원래 크기면 앨범으로
    else if (!fingers.current.size) keep()
  }
  return {
    el,
    mag,
    flat,
    /** 지금 확대 중이거나 방금 두 손가락을 썼는지: 그렇다면 넘기기·누르기로 치지 않는다 */
    busy: () => view.current.s > 1 || pinched.current,
    /** 그 자리를 크게 (두 번 누르기) */
    zoomAt: (p: Spot) => {
      const q = spot(p)
      set(pinchTo(FLAT, 2.4, q, q), true)
      keep()
    },
    bind: {
      onPointerDown: (e: PointerEvent) => {
        if (e.isPrimary) {
          fingers.current.clear()
          pinched.current = false
        }
        if (off(e)) return
        fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
        if (fingers.current.size > 1) pinched.current = true
        if (el.current) el.current.style.willChange = 'transform' // 움직이는 동안 매번 새로 그리지 않게
      },
      onPointerMove: (e: PointerEvent) => {
        const old = fingers.current.get(e.pointerId)
        if (!old) return
        const before = [...fingers.current.values()]
        fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
        const after = [...fingers.current.values()]
        const v = view.current
        if (after.length === 2) {
          const a = between(before[0], before[1])
          const b = between(after[0], after[1])
          if (a.dist < 1) return
          set(pinchTo(v, Math.min(MAX, Math.max(1, (v.s * b.dist) / a.dist)), spot(a), spot(b)))
        } else if (after.length === 1 && v.s > 1) {
          const m = turn(e.clientX - old.x, e.clientY - old.y)
          set({ s: v.s, x: v.x + m.x, y: v.y + m.y })
        }
      },
      onPointerUp: lift,
      onPointerCancel: lift,
      // 키워서 옮기다 잠깐 멈추면 '이미지 저장' 메뉴가 떠서 끊기지 않게
      onContextMenu: (e: SyntheticEvent) => {
        if (view.current.s > 1 || pinched.current) e.preventDefault()
      },
    },
  }
}
