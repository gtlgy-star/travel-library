import { useEffect, useState } from 'react'
import { Notice } from './Notice'
import type { Source } from './sources'
import type { AlbumSummary } from './types'
import { seen, useVideo, type VideoInfo } from './video'
import { VideoPlayer } from './VideoPlayer'

/** 따로 뜬 창의 화면(#/video/<앨범>/<초>): 영상만 있다 */
export function VideoPage({ source, summary, info, start }: { source: Source; summary: AlbumSummary; info: VideoInfo | undefined; start: number }) {
  useState(() => info && seen.set(info.file, start))
  const video = useVideo(source, summary.id, info)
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
  return <VideoPlayer alone source={source} title={summary.title} video={video} onClose={close} />
}
