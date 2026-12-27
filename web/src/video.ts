import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import type { Source } from './sources'

/**
 * 앨범에 딸린 영상. 앨범이 중심이고 영상은 덤이다: 없으면 아무 표시도 없다.
 * 서재 폴더의 '영상/<앨범 id>/' 에 앨범마다 따로 둔다: 앨범 폴더 밖이라 '앨범만' 공유하면 영상은 열리지 않는다.
 * '영상/videos.json' 은 내 서재가 읽는 전체 목록, '영상/<앨범 id>/videos.json' 은 공유받은 사람이 읽는 그 앨범의 목록.
 */
export interface VideoInfo {
  /** source 안에서의 경로 */
  file: string
  poster: string
  seconds: number
  size: number
  /** 쇼츠(9:16)인지. 아니면 가로 여행 영상 */
  tall?: boolean
  /** 쇼츠가 여러 편일 때의 이름 */
  title?: string
  /** 얼굴과 머리카락을 그림으로 바꾼 쇼츠. 파일 이름은 원본 뒤에 d (…-s1.mp4 → …-s1d.mp4) */
  drawn?: boolean
}
/** 앨범 id → 가로 영상 먼저, 그다음 쇼츠 */
export type Videos = Record<string, VideoInfo[]>

export const VIDEO_DIR = '영상'

/** 앨범의 영상 폴더 (서재 폴더 기준) */
export const videoFolder = (id: string) => `${VIDEO_DIR}/${id}`

async function read(source: Source, path: string, dir: (id: string) => string): Promise<Videos> {
  try {
    const { videos = {}, shorts = {} } = await source.json<{ videos?: Record<string, VideoInfo>; shorts?: Record<string, VideoInfo[]> }>(path)
    const all: Videos = {}
    for (const [id, v] of Object.entries(videos)) all[id] = [v]
    for (const [id, list] of Object.entries(shorts)) all[id] = [...(all[id] ?? []), ...list.map((v) => ({ ...v, tall: true }))]
    for (const id in all) all[id] = all[id].map((v) => ({ ...v, file: dir(id) + v.file, poster: dir(id) + v.poster }))
    return all
  } catch {
    return {} // 영상이 아직 하나도 없는 서재, 또는 영상 공유가 꺼진 링크
  }
}

/** 내 서재의 모든 영상 */
export const loadVideos = (source: Source) => read(source, `${VIDEO_DIR}/videos.json`, (id) => `${videoFolder(id)}/`)
/** 공유받은 앨범의 영상 (source 는 그 앨범의 영상 폴더) */
export const loadSharedVideos = async (source: Source): Promise<VideoInfo[]> => Object.values(await read(source, 'videos.json', () => ''))[0] ?? []

export function runtime(sec: number) {
  const s = Math.round(sec)
  return [s >= 60 && `${Math.floor(s / 60)}분`, s % 60 && `${s % 60}초`].filter(Boolean).join(' ')
}

/** 고르기 화면의 줄: 영상 번호 한 개, 또는 같은 쇼츠의 [원본, 그림체] 두 개 */
export function clipRows(list: VideoInfo[]): number[][] {
  const mate = (v: VideoInfo) => (v.drawn ? list.findIndex((o) => !o.drawn && o.file.replace(/\.mp4$/, 'd.mp4') === v.file) : -1)
  const mates = list.map(mate)
  return list.flatMap((_, i) => {
    if (mates[i] >= 0) return [] // 원본의 줄에 함께 놓인다
    const drawn = mates.indexOf(i)
    return [drawn < 0 ? [i] : [i, drawn]]
  })
}

/** 단추와 책장 표시의 글자: 영상 / 쇼츠 / 영상·쇼츠 */
export function clipLabel(list: VideoInfo[] | undefined) {
  if (!list?.length) return null
  return [list.some((v) => !v.tall) && '영상', list.some((v) => v.tall) && '쇼츠'].filter(Boolean).join('·')
}

// ------------------------------------------------ 바로 재생 (서비스 워커)

let ready: Promise<boolean> | null = null
let pass: () => Promise<string>

/** 영상 전용 서비스 워커를 준비한다. token: 로그인 토큰, 공유받은 사람은 'key:<공개 API 키>'. 쓸 수 없는 브라우저면 false (그때는 전체를 받아서 보여 준다) */
export function videoWorker(token: () => Promise<string>): Promise<boolean> {
  if (!('serviceWorker' in navigator)) return Promise.resolve(false)
  pass = token
  if (!ready) {
    const sw = navigator.serviceWorker
    sw.addEventListener('message', (e) => {
      if (e.data !== 'drive-token') return
      const port = e.ports[0]
      pass().then(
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

/** 따로 뜬 창의 주소: 앨범의 영상 주소(base) / 초 / 몇 번째 영상. base 는 내 서재면 '#/video/<앨범>', 공유 링크면 '#/p/<글자>…/v' */
export const videoHash = (base: string, n: number, sec: number) => `${base}/${Math.floor(sec)}/${n}`
export const ownVideo = (id: string) => `#/video/${encodeURIComponent(id)}`

let away: { win: Window; base: string; list: VideoInfo[] } | null = null
const watchers = new Set<() => void>()
const tell = () => watchers.forEach((f) => f())

/** 따로 뜬 창에서 보던 곳을 받아 둔다: 창을 닫고 앨범에서 다시 열어도 이어진다. 돌려주는 값은 그 창에서 보는 영상 */
function follow({ win, base, list }: { win: Window; base: string; list: VideoInfo[] }): number | null {
  try {
    const { hash } = win.location
    const at = hash.startsWith(`${base}/`) && /^\/(\d+)\/(\d+)/.exec(hash.slice(base.length))
    const info = at && list[Number(at[2])]
    if (!info) return null
    seen.set(info.file, Number(at[1]))
    return Number(at[2])
  } catch {
    return null // 그 창이 다른 사이트로 옮겨 간 경우
  }
}

/**
 * 영상을 따로 뜨는 창(휴대폰은 새 탭)으로 연다. 보던 앨범은 그대로 남는다. 창이 막혔으면 false.
 * 같은 서재에서 연 창에는 로그인 상태(sessionStorage)가 함께 넘어가므로 다시 로그인하지 않는다.
 * 영상 창은 하나만 둔다: 같은 영상이 이미 떠 있으면 앞으로 꺼내고(휴대폰은 탭을 앞으로 꺼낼 수 없어 새로 연다), 다른 영상이면 바꿔 연다.
 */
export function openVideoWindow(base: string, list: VideoInfo[], n: number): boolean {
  const old = away && !away.win.closed ? away : null
  if (old && follow(old) === n && old.base === base && !window.matchMedia('(pointer: coarse)').matches) {
    old.win.focus()
    return true
  }
  const tall = list[n].tall
  const h = Math.round(tall ? Math.min(960, screen.availHeight * 0.82) : (Math.min(1120, screen.availWidth * 0.6) * 9) / 16)
  const w = Math.round(tall ? (h * 9) / 16 : (h * 16) / 9)
  const win = window.open(videoHash(base, n, seen.get(list[n].file) ?? 0), '_blank', `popup,width=${w},height=${h}`)
  if (!win) return false
  old?.win.close()
  const mine = { win, base, list }
  away = mine
  tell()
  const t = setInterval(() => {
    if (away !== mine) return clearInterval(t)
    if (win.closed) {
      clearInterval(t)
      away = null
      return tell()
    }
    follow(mine)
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

const NONE: VideoInfo[] = []

/** 앨범의 영상들(base: 새 창의 주소 앞부분). 앨범을 열 때 주소와 대표 그림만 준비해 두어, 누르면 바로 시작한다 */
export function useVideo(source: Source, base: string, list: VideoInfo[] = NONE, first: number | null = null) {
  const [at, setAt] = useState(first) // 보는 중인 영상 (없으면 null)
  const [choosing, setChoosing] = useState(false)
  const [blocked, setBlocked] = useState(false) // 브라우저가 새 창을 막음
  const [last, setLast] = useState(first) // 목록에서 '보던 영상' 표시
  const [urls, setUrls] = useState<Record<string, string>>({}) // 빈 글자: 바로 재생할 수 없어 전체를 받아야 함
  const [posters, setPosters] = useState<Record<string, string>>({})
  const key = list.map((v) => v.file).join('|')
  useEffect(() => {
    let live = true
    for (const { file, poster, size } of list) {
      const put = (u: string | null) => live && setUrls((m) => ({ ...m, [file]: u ?? '' }))
      source.video(file, size).then(put, () => put(null))
      source.image(poster).then((u) => live && setPosters((m) => ({ ...m, [file]: u })), () => {})
    }
    return () => {
      live = false
      setUrls({})
      setPosters({})
    }
    // 10분마다 목록을 다시 읽어도 같은 영상이면 그대로 둔다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, key])

  const inside = first !== null // 따로 뜬 창 안
  /** 영상을 고르면: 앨범에서는 새 창으로 열고 앨범은 그대로 둔다. 새 창이 막혔을 때만 앨범 위에서 보여 준다 */
  const pick = useCallback(
    (n: number) => {
      setChoosing(false)
      setLast(n)
      if (inside) return setAt(n)
      const opened = openVideoWindow(base, list, n)
      setBlocked(!opened)
      setAt(opened ? null : n)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [inside, base, key],
  )
  const choose = useCallback(() => {
    setAt(null)
    setChoosing(true)
  }, [])
  const close = useCallback(() => {
    setAt(null)
    setChoosing(false)
  }, [])
  /** 앨범의 단추: 한 편이면 바로 열고, 두 편 이상이면 고르기 */
  const count = list.length
  const show = useCallback(() => (count > 1 ? choose() : pick(0)), [count, choose, pick])

  return useMemo(
    () =>
      list.length
        ? { base, list, urls, posters, at, last, choosing, label: clipLabel(list)!, open: at !== null, blocked, show, pick, choose, close }
        : null,
    [base, list, urls, posters, at, last, choosing, blocked, show, pick, choose, close],
  )
}
export type AlbumVideo = NonNullable<ReturnType<typeof useVideo>>
