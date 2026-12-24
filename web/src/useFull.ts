import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'

/**
 * 전체 화면: 주소창·메뉴바를 숨기고 가로로 돌려 앨범과 넘김 버튼만 남긴다.
 * 화면을 못 돌리는 기기(아이폰, 일부 앱 안 브라우저)는 앨범 자체를 90도 돌려 채운다 (rot).
 */
export function useFull(host: RefObject<HTMLElement | null>) {
  const [full, setFull] = useState(false)
  const [rot, setRot] = useState(false)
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
  }, [])

  const enterFull = useCallback(async () => {
    const so = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }
    want.current = true
    setFull(true)
    try {
      await host.current?.requestFullscreen?.({ navigationUI: 'hide' })
    } catch {
      /* 전체 화면을 못 쓰는 기기: 화면 안에서만 채운다 */
    }
    if (!want.current) return leaveFull()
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
