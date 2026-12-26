import { useCallback, useEffect, useRef, useState } from 'react'
import { trackOf } from './music'
import type { Source } from './sources'
import type { Album } from './types'
import { useVideoWindow } from './video'

const KEY = 'memorium.music'
const RISE = 5 // 초: 갑자기 커지지 않게 서서히
const AGAIN = 2 // 초: 단추로 직접 다시 켤 때는 금방
const LOUD = 0.55
const FIRST = 5 // 이만큼의 쪽을 먼저 받고 나서 음악

/** 조용한 데서 천천히 커지는 곡선 (귀에는 고르게 커지는 것으로 들린다) */
const curve = Float32Array.from({ length: 64 }, (_, i) => LOUD * (i / 63) ** 2)

/**
 * 앨범의 배경음악과 미리 받기 (공유받은 앨범과 내 앨범 모두 같은 곡).
 * 받는 순서: 표지와 처음 몇 쪽 → 음악 → 나머지 쪽의 작은 이미지. 음악을 기다리느라 앨범이 늦어지지 않는다.
 * 브라우저는 누르기 전에는 소리를 막으므로, 공유받은 앨범은 처음 누를 때(보통 '앨범 펼치기') 시작한다.
 * 내 앨범은 서재에서 눌러 들어오므로 바로 시작해 보고, 막히면 다음에 누를 때 시작한다.
 * quiet: 영상을 보는 동안은(따로 띄운 창에서 볼 때도) 멈추고, 끝나면 듣던 곳부터 다시 서서히.
 */
export function useMusic(source: Source, base: string, album: Album | null, shared: boolean, watching = false) {
  const apart = useVideoWindow()
  const quiet = watching || apart
  const url = album ? trackOf(album) : null
  const [wish, setWish] = useState(() => localStorage.getItem(KEY) !== 'off')
  const rig = useRef<{ audio: HTMLAudioElement; ctx: AudioContext | null; gain: GainNode | null } | null>(null)
  const wishRef = useRef(wish)
  const started = useRef(false)
  const quietRef = useRef(quiet)
  const turn = useRef(0) // 가장 최근의 재생 시도. 그 전 시도가 뒤늦게 풀리면 버린다
  const [note, setNote] = useState(false) // 이 앨범에서 처음 소리가 날 때 한 번 알리는 말
  const told = useRef(false)

  const begin = useRef(() => {}) // 누르지 않고 시작해 보기 (내 앨범)

  // 미리 받기
  useEffect(() => {
    if (!album) return
    let live = true
    const small = (i: number) => source.image(`${base}/${album.pages[i].small}`).catch(() => {})
    const saver = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData
    ;(async () => {
      await Promise.all(album.pages.slice(0, FIRST).map((_, i) => small(i)))
      const a = rig.current?.audio
      if (!live) return
      // 이미 눌러서 재생이 시작됐으면 load() 가 그 재생을 끊으므로 건너뛴다
      if (a && a.paused && wishRef.current && a.preload !== 'auto') {
        a.preload = 'auto'
        a.load()
        await new Promise((r) => {
          a.addEventListener('canplaythrough', r, { once: true })
          setTimeout(r, 6000)
        })
      }
      if (!live) return
      if (!shared) return void begin.current()
      if (saver) return // 데이터 절약을 켠 휴대폰
      for (let i = FIRST; live && i < album.pages.length; i += 2) await Promise.all([i, i + 1].filter((k) => k < album.pages.length).map(small))
    })()
    return () => {
      live = false
    }
  }, [shared, album, source, base])

  // 소리 내기. 아이폰은 audio.volume 을 바꿀 수 없어 GainNode 로 크기를 조절한다
  useEffect(() => {
    if (!url) return
    const audio = new Audio()
    audio.preload = 'none'
    audio.loop = true
    audio.src = url
    rig.current = { audio, ctx: null, gain: null }
    return () => {
      audio.pause()
      audio.removeAttribute('src')
      rig.current?.ctx?.close().catch(() => {})
      rig.current = null
      started.current = false
    }
  }, [url])

  /** 누르는 동작 안에서 불러야 한다 */
  const rise = useCallback(async (sec = RISE) => {
    const r = rig.current
    if (!r) return
    const mine = ++turn.current
    try {
      if (!r.ctx) {
        r.ctx = new AudioContext()
        r.gain = r.ctx.createGain()
        r.gain.gain.value = 0
        r.ctx.createMediaElementSource(r.audio).connect(r.gain).connect(r.ctx.destination)
      }
      const { ctx, gain, audio } = r
      gain!.gain.cancelScheduledValues(0)
      gain!.gain.value = 0
      const woke = ctx.resume()
      await audio.play()
      await woke
      if (mine !== turn.current || r !== rig.current) return
      if (!wishRef.current || document.hidden || quietRef.current) return audio.pause()
      gain!.gain.setValueCurveAtTime(curve, ctx.currentTime, sec)
      if (!told.current) {
        told.current = true
        setNote(true)
      }
    } catch {
      if (mine === turn.current) started.current = false // 아직 막혀 있음: 다음에 누를 때 다시
    }
  }, [])
  const start = useCallback(() => {
    if (started.current || !wishRef.current || !rig.current || quietRef.current) return
    started.current = true
    rise()
  }, [rise])

  useEffect(() => {
    begin.current = () => {
      if (started.current || !navigator.userActivation?.hasBeenActive) return
      start()
      // 아이폰 등: 재생은 되는 척하고 소리만 막혀 있으면 멈추고 다음 누르기를 기다린다
      setTimeout(() => {
        const r = rig.current
        if (!r?.ctx || r.ctx.state === 'running') return
        turn.current++
        r.audio.pause()
        started.current = false
      }, 1200)
    }
  }, [start])

  // 처음 누를 때 시작. 창이나 사진이 클릭을 멈춰 세워도 듣도록 capture 로 받는다
  useEffect(() => {
    if (!url) return
    const on = ['click', 'keydown'] as const
    on.forEach((t) => window.addEventListener(t, start, true))
    return () => on.forEach((t) => window.removeEventListener(t, start, true))
  }, [url, start])

  // 다른 앱으로 가거나 화면을 끄면 멈추고, 돌아오면 다시 서서히
  useEffect(() => {
    if (!url) return
    const see = () => {
      if (document.hidden) rig.current?.audio.pause()
      else if (started.current && wishRef.current && !quietRef.current) rise()
    }
    document.addEventListener('visibilitychange', see)
    return () => document.removeEventListener('visibilitychange', see)
  }, [url, rise])

  useEffect(() => {
    if (quietRef.current === quiet) return
    quietRef.current = quiet
    if (quiet) {
      turn.current++
      rig.current?.audio.pause()
    } else if (started.current && wishRef.current) rise()
  }, [quiet, rise])

  useEffect(() => {
    if (!note) return
    const t = setTimeout(() => setNote(false), 7000) // 나타나기까지 1.6초(책이 펼쳐지는 동안) + 5초 남짓
    return () => clearTimeout(t)
  }, [note])

  const toggle = useCallback(() => {
    const now = !wishRef.current
    wishRef.current = now
    setWish(now)
    localStorage.setItem(KEY, now ? 'on' : 'off')
    if (now) {
      started.current = true
      rise(AGAIN)
    } else rig.current?.audio.pause()
  }, [rise])

  return { has: !!url, on: wish, toggle, note }
}
