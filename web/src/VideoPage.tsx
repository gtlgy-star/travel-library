import { useEffect, useState } from 'react'
import { Notice } from './Notice'
import type { Source } from './sources'
import type { AlbumSummary } from './types'
import { ClipList } from './ClipList'
import { seen, useVideo, type VideoInfo } from './video'
import { VideoPlayer } from './VideoPlayer'

/** 따로 뜬 창의 화면(#/video/<앨범>/<초>/<몇 번째>): 영상만 있다 */
export function VideoPage({ source, summary, list, n, start }: { source: Source; summary: AlbumSummary; list: VideoInfo[] | undefined; n: number; start: number }) {
  const first = list && n < list.length ? n : 0
  useState(() => list && seen.set(list[first].file, start))
  const video = useVideo(source, summary.id, list, first)
  useEffect(() => {
    document.title = `${summary.title} 영상`
  }, [summary.title])
  const album = `#/album/${encodeURIComponent(summary.id)}`
  if (!video)
    return (
      <Notice title="영상을 찾지 못했습니다">
        <p>
          <a href={album}>앨범 보기</a>
        </p>
      </Notice>
    )
  const close = () => {
    window.close()
    setTimeout(() => (location.hash = album), 300) // 주소로 직접 연 창은 스스로 닫지 못한다: 앨범으로
  }
  if (video.at === null)
    return (
      <div className="vid">
        <ClipList video={video} onClose={() => video.pick(video.last ?? 0)} />
      </div>
    )
  return <VideoPlayer key={video.at} alone source={source} title={summary.title} video={video} n={video.at} onClose={close} />
}
