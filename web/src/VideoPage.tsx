import { useEffect, useState } from 'react'
import { Notice } from './Notice'
import type { Source } from './sources'
import { ClipList } from './ClipList'
import { seen, useVideo, type VideoInfo } from './video'
import { VideoPlayer } from './VideoPlayer'

interface Props {
  source: Source
  title: string
  /** 이 화면의 주소 앞부분 */
  base: string
  /** 이 영상의 앨범 주소 */
  album: string
  list: VideoInfo[] | undefined
  n: number
  start: number
}

/** 따로 뜬 창의 화면(<base>/<초>/<몇 번째>): 영상만 있다. 내 서재와 공유받은 사람이 함께 쓴다 */
export function VideoPage({ source, title, base, album, list, n, start }: Props) {
  const first = list && n < list.length ? n : 0
  useState(() => list && seen.set(list[first].file, start))
  const video = useVideo(source, base, list, first)
  useEffect(() => {
    document.title = `${title} 영상`
  }, [title])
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
  return <VideoPlayer key={video.at} alone source={source} title={title} video={video} n={video.at} onClose={close} />
}

/** 영상 목록을 기다리는 동안 */
export function VideoWait() {
  return (
    <div className="vid">
      <div className="vid-say" role="status">
        <p>영상을 불러오는 중…</p>
      </div>
    </div>
  )
}
