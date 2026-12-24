import { useEffect, useState, type RefObject } from 'react'

/** 안드로이드 크롬의 '전체 화면을 종료하려면…' 안내는 3.8초 떠 있다 (화면이 돌아가는 시간을 더해 5초) */
const SECONDS = 5

/**
 * 전체 화면이 되면 브라우저가 화면 아래에 안내를 띄운다. 사이트에서 없앨 수 없으므로
 * 그동안 앨범 옆 빈 자리에서 곧 사라진다고 알려 주고 함께 사라진다.
 */
export function FullNote({ host, blank, rot }: { host: RefObject<HTMLElement | null>; blank: number; rot: boolean }) {
  const [left, setLeft] = useState(0)

  useEffect(() => {
    const on = () => setLeft(document.fullscreenElement && document.fullscreenElement === host.current ? SECONDS : 0)
    document.addEventListener('fullscreenchange', on)
    return () => document.removeEventListener('fullscreenchange', on)
  }, [host])
  useEffect(() => {
    if (!left) return
    const t = setTimeout(() => setLeft(left - 1), 1000)
    return () => clearTimeout(t)
  }, [left])

  if (!left) return null
  const side = blank >= 92
  return (
    <div className={`pv-note${side ? '' : ' over'}${left === 1 ? ' bye' : ''}`} style={side ? { width: blank } : undefined} role="status">
      <p>{rot ? '화면' : '아래'} 안내는 곧 사라져요</p>
      <b aria-hidden="true">{left}</b>
      <p>편안히 감상하세요</p>
    </div>
  )
}
