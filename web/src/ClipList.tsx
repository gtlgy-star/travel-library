import { Dialog } from './Dialog'
import { Icon } from './Icons'
import { clipRows, runtime, type AlbumVideo, type VideoInfo } from './video'
import './video.css'

const name = (v: VideoInfo) => v.title ?? (v.tall ? '쇼츠' : '여행 영상')

/** 영상 고르기: 가로 영상과 쇼츠를 대표 그림으로 (휴대폰은 아래에서, PC는 가운데에 뜬다). 얼굴을 그림으로 바꾼 판(애니)도 있는 쇼츠는 한 줄을 실사와 반씩 나눈다 */
export function ClipList({ video, onClose }: { video: AlbumVideo; onClose: () => void }) {
  const pic = (v: VideoInfo) => {
    const tall = v.tall ? 'tall' : ''
    return video.posters[v.file] ? <img className={tall} src={video.posters[v.file]} alt="" /> : <i className={tall} />
  }
  const go = (
    <span className="clip-go">
      <Icon name="play" />
    </span>
  )
  return (
    <Dialog
      title="영상 고르기"
      onClose={onClose}
      actions={
        <button className="btn" onClick={onClose}>
          닫기
        </button>
      }
    >
      <ul className="clips">
        {clipRows(video.list).map((row) => {
          const v = video.list[row[0]]
          if (row.length > 1)
            return (
              <li key={v.file} className="clip-duo">
                <p className="clip-txt clip-name">
                  <b>{name(v)}</b>
                  <small>쇼츠 · {runtime(v.seconds)}</small>
                </p>
                <div className="clip-half">
                  {row.map((i) => {
                    const one = video.list[i]
                    const kind = one.drawn ? '애니' : '실사'
                    const last = video.last === i
                    return (
                      <button key={one.file} onClick={() => video.pick(i)} aria-label={`${name(v)} ${kind}${last ? ', 보던 영상' : ''}`}>
                        <span className="clip-pic">
                          {pic(one)}
                          {last && <small className="clip-last">보던 영상</small>}
                        </span>
                        <span className="clip-txt">
                          <b>{kind}</b>
                        </span>
                        {go}
                      </button>
                    )
                  })}
                </div>
              </li>
            )
          return (
            <li key={v.file}>
              <button onClick={() => video.pick(row[0])}>
                <span className="clip-pic">{pic(v)}</span>
                <span className="clip-txt">
                  <b>{name(v)}</b>
                  <small>
                    {v.tall ? '쇼츠' : '가로 영상'}
                    {v.drawn && ' · 애니'} · {runtime(v.seconds)}
                  </small>
                  {video.last === row[0] && <small className="clip-last">보던 영상</small>}
                </span>
                {go}
              </button>
            </li>
          )
        })}
      </ul>
    </Dialog>
  )
}
