import { useEffect, useMemo, useState } from 'react'
import { Reader } from './Reader'
import { makeSharedSource } from './sources'
import type { Album, AlbumSummary } from './types'

/** 공유 링크로 연 앨범 한 권 (로그인 없음). 서재 목록·다른 앨범에는 갈 수 없다. */
export function SharedView({ id, startPage }: { id: string; startPage: number }) {
  const made = useMemo(() => {
    try {
      return { source: makeSharedSource(id), error: null }
    } catch (e) {
      return { source: null, error: (e as Error).message }
    }
  }, [id])
  const [summary, setSummary] = useState<AlbumSummary | null>(null)
  const [error, setError] = useState<string | null>(made.error)

  useEffect(() => {
    if (!made.source) return
    made.source
      .json<Album>('album.json')
      .then((a) => {
        document.title = `${a.title} — 여행 사진책`
        setSummary({
          id: a.id,
          title: a.title,
          start: a.start,
          end: a.end,
          year: a.year,
          regions: a.regions,
          folder: '.',
          cover: a.cover,
          page_count: a.page_count,
          pdf: a.pdf,
          photos: a.photos.length,
          version: 0,
          updated_at: '',
        })
      })
      .catch((e) => setError(String(e?.message ?? e)))
  }, [made])

  if (error)
    return (
      <div className="center-msg">
        <p className="eyebrow">TRAVEL PHOTOBOOK</p>
        <h1>앨범을 열 수 없습니다</h1>
        <p className="dim">
          {/Failed to fetch|NetworkError|Load failed/i.test(error)
            ? 'Google 이 잠시 연결을 막았거나 인터넷이 끊겼습니다. 몇 분 뒤 다시 열어 주세요.'
            : /공유|없는 파일|Drive 오류 40[34]/.test(error)
              ? '공유가 끝났거나 주소가 잘못된 링크입니다.'
              : error}
        </p>
      </div>
    )
  if (!summary || !made.source) return <p className="dim pad">사진책을 펼치는 중…</p>
  return <Reader source={made.source} summary={summary} startPage={startPage} sharedId={`#/s/${encodeURIComponent(id)}`} />
}
