import { useEffect, useState, type RefObject } from 'react'

/** 안드로이드 크롬의 '전체 화면을 종료하려면…' 안내는 10초 떠 있다 (버튼이 있는 안내의 최소 시간) */
const SECONDS = 10

/**
 * 전체 화면이 되면 브라우저가 화면 아래에 안내를 띄운다. 사이트에서 없앨 수 없으므로
 * 그동안 앨범 왼쪽 빈 자리(blank: 그 너비)에서 곧 사라진다고 알려 주고 함께 사라진다.
 */
export function FullNote({ host, blank }: { host: RefObject<HTMLElement | null>; blank: number }) {
  // 남은 초. 0 은 브라우저 안내보다 먼저 없어지지 않게 잠깐 더 머물다 흐려지는 동안, null 은 없음
  const [left, setLeft] = useState<number | null>(null)

  useEffect(() => {
    const on = () => setLeft(document.fullscreenElement && document.fullscreenElement === host.current ? SECONDS : null)
    document.addEventListener('fullscreenchange', on)
    return () => document.removeEventListener('fullscreenchange', on)
  }, [host])
  useEffect(() => {
    if (left === null) return
    const t = setTimeout(() => setLeft(left ? left - 1 : null), 1000)
    return () => clearTimeout(t)
  }, [left])

  if (left === null) return null
  const side = blank >= 92 // 자리가 좁으면 앨범 아래쪽에 가는 띠로
  return (
    <div className={`pv-note${side ? '' : ' slim'}${left ? '' : ' bye'}`} style={side ? { width: blank } : undefined} role="status">
      <span>시스템 안내는 곧 사라집니다</span>
      <b aria-hidden="true">{left}</b>
      <span>편안히 감상하세요</span>
    </div>
  )
}
