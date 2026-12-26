import { ClipList } from './ClipList'
import { AlbumViewer, type ViewerProps } from './PhoneViewer'
import type { Source } from './sources'
import { useVideo, type VideoInfo } from './video'
import { VideoPlayer } from './VideoPlayer'

/** 앨범과 거기 딸린 영상: 내 서재와 공유받은 사람이 같은 모습으로 본다 */
export function AlbumWithVideo({ films, base, list, ...props }: ViewerProps & {
  /** 영상을 읽는 곳 */
  films: Source
  /** 영상 새 창의 주소 앞부분 */
  base: string
  list: VideoInfo[] | undefined
}) {
  const video = useVideo(films, base, list)
  return (
    <>
      <AlbumViewer {...props} video={video} />
      {video && video.at !== null && (
        <VideoPlayer key={video.at} source={films} title={props.summary.title} video={video} n={video.at} onClose={video.close} />
      )}
      {video?.choosing && <ClipList video={video} onClose={video.close} />}
    </>
  )
}
