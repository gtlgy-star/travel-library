import { useEffect, useMemo, useState } from 'react'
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

/** 앨범의 영상. 앨범을 열 때 주소와 대표 그림만 준비해 두어, 누르면 바로 시작한다 */
export function useVideo(source: Source, info: VideoInfo | undefined) {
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
  return useMemo(() => (info ? { info, url, poster, open, setOpen } : null), [info, url, poster, open])
}
export type AlbumVideo = NonNullable<ReturnType<typeof useVideo>>
