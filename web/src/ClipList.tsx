import { Dialog } from './Dialog'
import { Icon } from './Icons'
import { runtime, type AlbumVideo } from './video'
import './video.css'

/** 영상 고르기: 가로 영상과 쇼츠를 대표 그림으로 (휴대폰은 아래에서, PC는 가운데에 뜬다) */
export function ClipList({ video, onClose }: { video: AlbumVideo; onClose: () => void }) {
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
        {video.list.map((v, i) => (
          <li key={v.file}>
            <button onClick={() => video.pick(i)}>
              <span className="clip-pic">
                {video.posters[v.file] ? <img className={v.tall ? 'tall' : ''} src={video.posters[v.file]} alt="" /> : <i className={v.tall ? 'tall' : ''} />}
              </span>
              <span className="clip-txt">
                <b>{v.title ?? (v.tall ? '쇼츠' : '여행 영상')}</b>
                <small>
                  {v.tall ? '쇼츠' : '가로 영상'} · {runtime(v.seconds)}
                </small>
                {video.last === i && <small className="clip-last">보던 영상</small>}
              </span>
              <span className="clip-go">
                <Icon name="play" />
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  )
}
