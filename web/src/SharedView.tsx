import { useEffect, useMemo, useState } from 'react'
import { AlbumWithVideo } from './AlbumWithVideo'
import { Failed, Notice } from './Notice'
import { GONE } from './publicDrive'
import { makeSharedSource } from './sources'
import { summaryOf, type Album } from './types'
import { loadSharedVideos, type VideoInfo } from './video'
import { VideoPage, VideoWait } from './VideoPage'

/** 영상 새 창: 어디부터, 몇 번째 */
export interface Watch {
  start: number
  n: number
}

/** 공유 링크로 연 앨범 한 권 (로그인 없음). 서재 목록·다른 앨범에는 갈 수 없다. */
export function SharedView({
  id,
  film,
  startPage,
  watch,
  link = `#/s/${encodeURIComponent(id)}`,
  back,
}: {
  id: string
  /** 영상도 함께 공유한 링크: 이 앨범의 영상 폴더 */
  film?: string
  startPage: number
  watch?: Watch
  /** 쪽 주소 앞부분 (공유 묶음에서 연 경우 다르다) */
  link?: string
  back?: { href: string; label: string }
}) {
  const made = useMemo(() => {
    try {
      return { source: makeSharedSource(id), films: film ? makeSharedSource(film) : null, error: null }
    } catch (e) {
      return { source: null, films: null, error: (e as Error).message }
    }
  }, [id, film])
  const [album, setAlbum] = useState<Album | null>(null)
  const [error, setError] = useState<string | null>(made.error)

  useEffect(() => {
    if (made.source) made.source.onGone = () => setError(GONE)
    made.source
      ?.json<Album>('album.json')
      .then((a) => {
        if (!back) document.title = `${a.title} — MEMORIDAM`
        setAlbum(a)
      })
      .catch((e) => setError(String(e?.message ?? e)))
  }, [made, back])
  const [clips, setClips] = useState<VideoInfo[] | null>(null)
  useEffect(() => {
    if (made.films) loadSharedVideos(made.films).then(setClips)
  }, [made])
  const summary = useMemo(() => album && summaryOf(album), [album])

  if (error) return <Failed error={error} />
  if (watch && made.films && (!clips || !summary)) return <VideoWait />
  if (!album || !summary || !made.source)
    return (
      <Notice>
        <p>앨범을 가져오는 중…</p>
      </Notice>
    )
  const films = made.films ?? made.source
  const base = `${link}/v`
  if (watch) return <VideoPage source={films} title={summary.title} base={base} album={link} list={clips ?? undefined} n={watch.n} start={watch.start} />
  return (
    <AlbumWithVideo films={films} base={base} list={clips ?? undefined} source={made.source} summary={summary} loaded={album} startPage={startPage} sharedId={link} back={back} />
  )
}
