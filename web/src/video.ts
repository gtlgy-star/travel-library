import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import type { Source } from './sources'

/** 앨범에 딸린 영상 (서재 폴더의 '영상/videos.json'). 앨범이 중심이고 영상은 덤이다: 없으면 아무 표시도 없다 */
export interface VideoInfo {
  file: string
  poster: string
  seconds: number
  size: number
}
export type Videos = Record<string, VideoInfo>

export const VIDEO_DIR = '영상'

export async function loadVideos(source: Source): Promise<Videos> {
  try {
    return (await source.json<{ videos: Videos }>(`${VIDEO_DIR}/videos.json`)).videos ?? {}
  } catch {
    return {} // 영상이 아직 하나도 없는 서재
  }
}

export const runtime = (s: number) => `${Math.floor(s / 60)}분${Math.round(s % 60) ? ` ${Math.round(s % 60)}초` : ''}`

// ------------------------------------------------ 바로 재생 (서비스 워커)

let ready: Promise<boolean> | null = null

/** 영상 전용 서비스 워커를 준비한다. 쓸 수 없는 브라우저면 false (그때는 전체를 받아서 보여 준다) */
export function videoWorker(token: () => Promise<string>): Promise<boolean> {
  if (!('serviceWorker' in navigator)) return Promise.resolve(false)
  if (!ready) {
    const sw = navigator.serviceWorker
    sw.addEventListener('message', (e) => {
      if (e.data !== 'drive-token') return
      const port = e.ports[0]
      token().then(
        (t) => port.postMessage(t),
        () => port.postMessage(null),
      )
    })
    sw.startMessages()
    ready = (async () => {
      await sw.register(`${import.meta.env.BASE_URL}sw.js`)
      if (sw.controller) return true
      return new Promise<boolean>((done) => {
        sw.addEventListener('controllerchange', () => done(true), { once: true })
        setTimeout(() => done(!!sw.controller), 5000)
      })
    })().catch(() => false)
    ready.then((ok) => {
      if (!ok) ready = null
    })
  }
  return ready
}

// ------------------------------------------------ 새 창으로 보기

/** 영상마다 보던 곳(초). 닫았다 다시 열면 이어서 본다 (이 화면을 여는 동안만) */
export const seen = new Map<string, number>()

export const videoHash = (id: string, sec: number) => `#/video/${encodeURIComponent(id)}/${Math.floor(sec)}`

let away: { win: Window; id: string } | null = null
const watchers = new Set<() => void>()
const tell = () => watchers.forEach((f) => f())

/**
 * 영상을 따로 뜨는 창(휴대폰은 새 탭)으로 연다. 창이 막혔으면 false.
 * 같은 서재에서 연 창에는 로그인 상태(sessionStorage)가 함께 넘어가므로 다시 로그인하지 않는다.
 */
export function openVideoWindow(id: string, file: string, sec: number): boolean {
  const w = Math.round(Math.min(1120, screen.availWidth * 0.6))
  const h = Math.round((w * 9) / 16)
  const win = window.open(videoHash(id, sec), 'memoridam-video', `popup,width=${w},height=${h}`)
  if (!win) return false
  const mine = { win, id }
  away = mine
  tell()
  const t = setInterval(() => {
    if (away !== mine) return clearInterval(t)
    if (win.closed) {
      clearInterval(t)
      away = null
      return tell()
    }
    try {
      // 새 창에서 보던 곳을 받아 두어, 창을 닫고 앨범에서 다시 열어도 이어진다
      const at = /^#\/video\/[^/]+\/(\d+)/.exec(win.location.hash)
      if (at) seen.set(file, Number(at[1]))
    } catch {
      /* 그 창이 다른 사이트로 옮겨 간 경우 */
    }
  }, 700)
  return true
}

/** 따로 띄운 영상 창이 열려 있는지 */
export const useVideoWindow = () =>
  useSyncExternalStore(
    (f) => {
      watchers.add(f)
      return () => watchers.delete(f)
    },
    () => !!away,
  )

/** 앨범의 영상. 앨범을 열 때 주소와 대표 그림만 준비해 두어, 누르면 바로 시작한다 */
export function useVideo(source: Source, id: string, info: VideoInfo | undefined) {
  const [open, setOpen] = useState(false)
  const [url, setUrl] = useState<string | null>(null)
  const [poster, setPoster] = useState<string | null>(null)
  const file = info?.file
  const pic = info?.poster
  const size = info?.size ?? 0
  useEffect(() => {
    if (!file) return
    let live = true
    source.video(`${VIDEO_DIR}/${file}`, size).then(
      (u) => live && setUrl(u ?? ''),
      () => live && setUrl(''),
    )
    return () => {
      live = false
      setUrl(null)
    }
  }, [source, file, size])
  useEffect(() => {
    if (!pic) return
    let live = true
    source.image(`${VIDEO_DIR}/${pic}`).then((u) => live && setPoster(u), () => {})
    return () => {
      live = false
      setPoster(null)
    }
  }, [source, pic])
  /** '영상' 단추: 새 창에 이미 떠 있으면 그 창을 앞으로 (휴대폰은 탭을 앞으로 꺼낼 수 없어 닫고 여기서 이어 본다) */
  const show = useCallback(() => {
    if (away && !away.win.closed) {
      if (away.id === id && !window.matchMedia('(pointer: coarse)').matches) return away.win.focus()
      away.win.close()
      away = null
      tell()
    }
    setOpen(true)
  }, [id])
  return useMemo(() => (info ? { id, info, url, poster, open, setOpen, show } : null), [id, info, url, poster, open, show])
}
export type AlbumVideo = NonNullable<ReturnType<typeof useVideo>>
