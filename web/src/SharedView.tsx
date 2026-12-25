import { useEffect, useMemo, useState } from 'react'
import { Failed, Notice } from './Notice'
import { AlbumViewer } from './PhoneViewer'
import { makeSharedSource } from './sources'
import { summaryOf, type Album } from './types'

/** 공유 링크로 연 앨범 한 권 (로그인 없음). 서재 목록·다른 앨범에는 갈 수 없다. */
export function SharedView({
  id,
  startPage,
  link = `#/s/${encodeURIComponent(id)}`,
  back,
}: {
  id: string
  startPage: number
  /** 쪽 주소 앞부분 (공유 묶음에서 연 경우 다르다) */
  link?: string
  back?: { href: string; label: string }
}) {
  const made = useMemo(() => {
    try {
      return { source: makeSharedSource(id), error: null }
    } catch (e) {
      return { source: null, error: (e as Error).message }
    }
  }, [id])
  const [album, setAlbum] = useState<Album | null>(null)
  const [error, setError] = useState<string | null>(made.error)

  useEffect(() => {
    made.source
      ?.json<Album>('album.json')
      .then((a) => {
        if (!back) document.title = `${a.title} — MEMORIDAM`
        setAlbum(a)
      })
      .catch((e) => setError(String(e?.message ?? e)))
  }, [made, back])
  const summary = useMemo(() => album && summaryOf(album), [album])

  if (error) return <Failed error={error} />
  if (!album || !summary || !made.source)
    return (
      <Notice>
        <p>앨범을 가져오는 중…</p>
      </Notice>
    )
  return <AlbumViewer source={made.source} summary={summary} loaded={album} startPage={startPage} sharedId={link} back={back} />
}
