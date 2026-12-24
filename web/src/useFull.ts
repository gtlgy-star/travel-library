import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { onBack } from './backstack'

/**
 * 전체 화면: 주소창·메뉴바를 숨기고 가로로 돌려 앨범과 넘김 버튼만 남긴다.
 * 화면을 못 돌리는 기기(아이폰, 일부 앱 안 브라우저)는 앨범 자체를 90도 돌려 채운다 (rot).
 */
export function useFull(host: RefObject<HTMLElement | null>) {
  const [full, setFull] = useState(false)
  const [rot, setRot] = useState(false)
  const [soft, setSoft] = useState(false) // 전체 화면을 못 쓰는 기기에서 화면 안에서만 채운 상태
  const want = useRef(false) // 켜는 도중에 끝내거나 화면을 떠났는지

  const leaveFull = useCallback(() => {
    want.current = false
    try {
      screen.orientation?.unlock?.()
    } catch {
      /* 무시 */
    }
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    setFull(false)
    setRot(false)
    setSoft(false)
  }, [])

  /** auto: 휴대폰을 가로로 들어 이미 앨범만 보일 때 주소창만 마저 숨기는 것 (뒤로 가기로 끝낼 것이 따로 없다) */
  const enterFull = useCallback(async (auto = false) => {
    const so = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }
    want.current = true
    setFull(true)
    try {
      await host.current?.requestFullscreen?.({ navigationUI: 'hide' })
    } catch {
      /* 전체 화면을 못 쓰는 기기: 화면 안에서만 채운다 */
    }
    if (!want.current) return leaveFull()
    setSoft(!auto && !document.fullscreenElement)
    try {
      await so?.lock?.('landscape')
    } catch {
      /* 못 돌리면 아래에서 앨범을 돌린다 */
    }
    if (!want.current) leaveFull()
  }, [host, leaveFull])

  useEffect(() => {
    const onFs = () => {
      if (!document.fullscreenElement) leaveFull() // 뒤로 가기·Esc 로 끝낸 경우
    }
    document.addEventListener('fullscreenchange', onFs)
    return () => {
      document.removeEventListener('fullscreenchange', onFs)
      if (want.current) leaveFull()
    }
  }, [leaveFull])

  // 진짜 전체 화면은 뒤로 가기를 브라우저가 처리한다. 흉내 낸 것은 우리가: 앨범에서 나가지 않고 작게만
  useEffect(() => (soft ? onBack(leaveFull) : undefined), [soft, leaveFull])

  // 전체 화면인데도 세로면 앨범을 돌린다 (기기가 돌아가는 시간을 잠깐 기다린 뒤 정한다)
  useEffect(() => {
    if (!full) return
    let t = 0
    const check = () => {
      clearTimeout(t)
      t = window.setTimeout(
        () => setRot(window.innerHeight > window.innerWidth && window.matchMedia('(pointer: coarse)').matches),
        250,
      )
    }
    check()
    window.addEventListener('resize', check)
    return () => {
      clearTimeout(t)
      window.removeEventListener('resize', check)
    }
  }, [full])

  return { full, rot, enterFull, leaveFull }
}
