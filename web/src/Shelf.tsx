import { useEffect, useState, type CSSProperties } from 'react'
import type { Source } from './sources'
import type { AlbumSummary } from './types'

/** '4월 25–26일'. 날짜를 모르는 콜라주 앨범(id 끝이 -collage)은 달까지만. */
export function period(a: AlbumSummary) {
  const [y1, m1, d1] = a.start.split('-').map(Number)
  const [y2, m2, d2] = a.end.split('-').map(Number)
  if (a.id.endsWith('-collage')) return `${m1}월`
  if (a.start === a.end) return `${m1}월 ${d1}일`
  if (y1 === y2 && m1 === m2) return `${m1}월 ${d1}–${d2}일`
  return `${m1}월 ${d1}일 – ${y1 === y2 ? '' : `${y2}년 `}${m2}월 ${d2}일`
}

/** 쪽 수(16~90쪽)에 맞춘 책 두께 px */
function thickness(pages: number, lo: number, hi: number) {
  return Math.round(lo + (hi - lo) * Math.min(1, Math.max(0, (pages - 16) / 74)))
}

/** 선반에 세운 책 한 권: 표지 정면 + 위·오른쪽 종이 단면 + 그림자. lit 이면 약한 조명을 비춘다. */
export function Book({
  source,
  album,
  thick: [lo, hi],
  lit,
  picked,
  onPick,
  href = `#/album/${encodeURIComponent(album.id)}`,
}: {
  source: Pick<Source, 'image'>
  album: AlbumSummary
  thick: [number, number]
  lit?: boolean
  picked?: boolean
  /** 있으면 앨범을 여는 대신 고른다 (공유 묶음) */
  onPick?: () => void
  href?: string
}) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    source
      .image(album.cover)
      .then((u) => alive && setUrl(u))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [source, album.cover])
  const style = {
    '--t': `${thickness(album.page_count, lo, hi)}px`,
    '--tm': `${hi}px`,
    '--ac': album.colors?.accent ?? '#8f4a35',
  } as CSSProperties
  const inner = (
    <>
      {lit && (
        <>
          <span className="lt" />
          <span className="lp" />
        </>
      )}
      <span className="book3">
        <span className="et" />
        <span className="er" />
        {url ? <img src={url} alt="" draggable={false} /> : <span className="cover-wait" />}
        <span className="hg" />
        {onPick && (
          <span className="pick-mark" aria-hidden>
            {picked ? '✓' : ''}
          </span>
        )}
      </span>
    </>
  )
  const cls = `spot${lit ? ' lit' : ''}${picked ? ' picked' : ''}`
  if (onPick)
    return (
      <button className={cls} style={style} aria-pressed={!!picked} aria-label={`${album.title} 고르기`} onClick={onPick}>
        {inner}
      </button>
    )
  return (
    <a className={cls} style={style} href={href} aria-label={`${album.title} 펼치기`}>
      {inner}
    </a>
  )
}
