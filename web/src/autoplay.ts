import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import type { PageFlip } from 'page-flip'
import type { Album, PageInfo } from './types'

/** 자동 넘김 속도. auto: 쪽에 담긴 사진 수와 글의 양에 맞춘다 */
export type Speed = 'auto' | '2' | '4' | '6' | '8'
export const SPEEDS: [Speed, string][] = [['auto', '자동'], ['2', '2초'], ['4', '4초'], ['6', '6초'], ['8', '8초']]
const KEY = 'memoridam.auto'
const saved = (): Speed => {
  const s = localStorage.getItem(KEY)
  return SPEEDS.some(([v]) => v === s) ? (s as Speed) : 'auto'
}

/** 날짜별 일정, 지도와 여정, 여행 메모: 읽을 글이 많은 쪽 */
const READING = new Set(['day', 'map', 'notes'])

const photosOf = (pages: PageInfo[]) => new Set(pages.flatMap((p) => p.slots.map((s) => s.photo))).size

/** '자동'일 때 지금 펼친 화면을 보는 시간(초). 쪽 종류와 사진 자리는 모든 앨범에 있어 예전 앨범도 그대로 쓴다 */
export function autoSeconds(album: Album, vis: number[]): number {
  const pages = vis.map((i) => album.pages[i]).filter(Boolean)
  const n = photosOf(pages)
  if (vis.includes(0) || vis.includes(album.pages.length - 1)) return 4 // 표지, 마지막 쪽
  if (pages.some((p) => READING.has(p.kind))) return 6
  if (pages.length > 1) return n >= 7 ? 6 : n >= 4 ? 5 : 4 // 두 쪽: 4~6초
  return n >= 4 ? 5 : n === 1 ? 3 : 4
}

const TICK = 100

export interface AutoPlay {
  on: boolean
  speed: Speed
  /** 넘길 쪽이 남아 있는지 */
  able: boolean
  toggle: () => void
  stop: () => void
  setSpeed: (s: Speed) => void
  /** 저절로 넘어가는 중인지. 그 순간 '다음'을 눌러도 두 번 넘어가지 않게 */
  turning: () => boolean
}

/**
 * 자동 넘김. 넘기는 효과가 끝나고 새 쪽의 그림이 보인 때부터 시간을 센다.
 * 확대·영상·공유·인쇄 같은 창이 뜨거나 다른 앱으로 가면 멈추고, 다시 누르기 전에는 넘어가지 않는다.
 */
export function useAutoPlay(o: {
  /** 남은 시간 테두리를 그릴 곳 (--auto: 0~1) */
  root: RefObject<HTMLElement | null>
  flip: RefObject<PageFlip | null>
  album: Album | null
  vis: number[]
  atEnd: boolean
  /** 앨범을 키워 보는 중처럼 창 없이 멈춰야 하는 때 */
  hold: boolean
  /** i 쪽의 그림이 화면에 그려질 준비가 됐는지 */
  ready: (i: number) => boolean
  /** 아직 못 받은 쪽을 다시 받는다 */
  load: (i: number) => void
}): AutoPlay {
  const [on, setOn] = useState(false)
  const [speed, set] = useState<Speed>(saved)
  const now = useRef(o)
  const gone = useRef(0) // 지금 화면을 본 시간(ms)
  const pressed = useRef(false)
  const mine = useRef(false) // 지금 넘어가는 것이 자동 넘김인지
  useEffect(() => {
    now.current = o
  })
  const stop = useCallback(() => setOn(false), [])

  // 쪽이 바뀌거나(직접 넘긴 것 포함) 보는 방식이 바뀌면 처음부터 센다
  const place = o.vis.join('-')
  useEffect(() => {
    gone.current = 0
    mine.current = false
  }, [place, speed, on])

  useEffect(() => {
    if (!on) return
    const el = o.root.current
    let last = performance.now()
    let asked = 0
    const draw = (v: number) => el?.style.setProperty('--auto', v.toFixed(3))
    const id = window.setInterval(() => {
      const t = performance.now()
      const step = Math.min(t - last, TICK * 3) // 잠들었다 깨어난 시간은 세지 않는다
      last = t
      const { flip, album, vis, atEnd, hold, ready, load } = now.current
      const state = flip.current?.getState()
      if (atEnd && state !== 'flipping') return setOn(false)
      if (hold || document.hidden || document.querySelector('[aria-modal]')) return setOn(false)
      if (!album || !flip.current) return
      const end = album.pages.length - 1
      const wait = vis.filter((i) => !ready(i))
      if (state === 'flipping' || state === 'user_fold' || pressed.current || wait.length) {
        gone.current = 0
        draw(0)
      } else {
        const need = (speed === 'auto' ? autoSeconds(album, vis) : Number(speed)) * 1000
        gone.current += step
        draw(Math.min(1, gone.current / need))
        if (gone.current < need) return
        const from = vis[vis.length - 1] + 1
        wait.push(...(vis.length > 1 || flip.current.getOrientation() === 'landscape' ? [from, from + 1] : [from]).filter((i) => i <= end && !ready(i)))
        if (!wait.length) {
          gone.current = 0
          mine.current = true
          flip.current.flipNext()
          return
        }
      }
      if (wait.length && t - asked > 1500) {
        asked = t
        wait.forEach(load)
      }
    }, TICK)
    const down = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest?.('.auto')) return
      pressed.current = true
    }
    const up = () => {
      pressed.current = false
    }
    const hide = () => document.hidden && setOn(false)
    window.addEventListener('pointerdown', down, true)
    window.addEventListener('pointerup', up, true)
    window.addEventListener('pointercancel', up, true)
    window.addEventListener('blur', stop) // PC 에서 다른 창·앱으로 간 때 (영상 새 창 포함)
    document.addEventListener('visibilitychange', hide)
    // 넘기는 동안 휴대폰 화면이 저절로 꺼지지 않게 (못 쓰는 브라우저는 그대로)
    let lock: { release: () => Promise<void> } | null = null
    let live = true
    navigator.wakeLock?.request('screen').then(
      (l) => {
        if (live) lock = l
        else l.release().catch(() => {})
      },
      () => {},
    )
    return () => {
      live = false
      up()
      clearInterval(id)
      lock?.release().catch(() => {})
      draw(0)
      window.removeEventListener('pointerdown', down, true)
      window.removeEventListener('pointerup', up, true)
      window.removeEventListener('pointercancel', up, true)
      window.removeEventListener('blur', stop)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [on, speed, stop, o.root])

  const setSpeed = useCallback((s: Speed) => {
    localStorage.setItem(KEY, s)
    set(s)
  }, [])
  const turning = useCallback(() => mine.current && now.current.flip.current?.getState() === 'flipping', [])
  return { on, speed, turning, able: !!o.album && !o.atEnd, toggle: () => setOn((v) => !v), stop, setSpeed }
}
