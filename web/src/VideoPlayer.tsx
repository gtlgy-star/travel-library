import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { Icon } from './Icons'
import type { Source } from './sources'
import { useModal } from './useModal'
import { openVideoWindow, seen, VIDEO_DIR, videoHash, type AlbumVideo } from './video'
import './video.css'

type Full = HTMLVideoElement & { webkitEnterFullscreen?: () => void }

interface Props {
  source: Source
  title: string
  video: AlbumVideo
  /** 몇 번째 영상 */
  n: number
  onClose: () => void
  /** 따로 뜬 창 안에서 보는 중 */
  alone?: boolean
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

/**
 * 영상 보기: 앨범 위에 뜨는 화면. 닫으면 보던 쪽으로 돌아간다.
 * 가로 영상은 브라우저의 조작 막대를, 쇼츠는 세로 화면에 맞춘 단추를 쓴다(누르면 멈추고, 재생하면 단추가 사라진다).
 */
export function VideoPlayer({ source, title, video, n, onClose, alone = false }: Props) {
  const box = useModal(onClose)
  const el = useRef<HTMLVideoElement>(null)
  const { file, size, tall = false, seconds } = video.list[n]
  const url = video.urls[file]
  const poster = video.posters[file]
  const [now, setNow] = useState(() => seen.get(file) ?? 0)
  const [mute, setMute] = useState(false)
  const [whole, setWhole] = useState<string | null>(null) // 전체를 받은 경우의 주소
  const [must, setMust] = useState(false) // 바로 재생이 안 되어 전체를 받아야 함
  const [got, setGot] = useState(0)
  const [error, setError] = useState(false)
  const [wait, setWait] = useState(true)
  const [playing, setPlaying] = useState(false)
  const [bar, setBar] = useState(true)
  const [touched, setTouched] = useState(0)
  const need = must || url === ''
  const src = whole ?? (need ? null : url)

  useEffect(() => {
    if (!need) return
    const stop = new AbortController()
    let made = ''
    source
      .wholeVideo(`${VIDEO_DIR}/${file}`, size, setGot, stop.signal)
      .then((u) => {
        made = u
        if (stop.signal.aborted) URL.revokeObjectURL(u)
        else setWhole(u)
      })
      .catch(() => !stop.signal.aborted && setError(true))
    return () => {
      stop.abort()
      if (made) URL.revokeObjectURL(made)
    }
  }, [need, source, file, size])

  useEffect(() => {
    const v = el.current
    if (!v || !src) return
    v.play().catch(() => setWait(false)) // 브라우저가 막으면 재생 단추를 누르면 된다
    return () => v.pause()
  }, [src])

  // 재생하는 동안은 제목 줄을 숨긴다 (화면을 건드리면 잠깐 다시 보인다)
  useEffect(() => {
    setBar(true)
    if (!playing) return
    const t = setTimeout(() => setBar(false), 3000)
    return () => clearTimeout(t)
  }, [playing, touched])

  const [blocked, setBlocked] = useState(false)
  const popOut = () => {
    if (openVideoWindow(video.id, video.list, n, el.current?.currentTime || seen.get(file) || 0)) onClose()
    else setBlocked(true)
  }

  const flip = () => {
    const v = el.current
    if (!v || !src) return
    if (v.paused) v.play().catch(() => {})
    else v.pause()
  }
  const seek = (t: number) => {
    const v = el.current
    if (!v || !src) return
    v.currentTime = Math.min(Math.max(t, 0), (v.duration || seconds) - 0.05)
    setNow(v.currentTime)
    setTouched((k) => k + 1)
  }
  const keys = (e: KeyboardEvent) => {
    if (!tall || e.target instanceof HTMLButtonElement || e.target instanceof HTMLInputElement) return
    if (e.key === ' ') flip()
    else if (e.key === 'ArrowLeft') seek(now - 5)
    else if (e.key === 'ArrowRight') seek(now + 5)
    else return
    e.preventDefault()
  }

  const large = async () => {
    const v = el.current as Full | null
    if (!v) return
    if (v.requestFullscreen) {
      try {
        await v.requestFullscreen()
        await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape')
      } catch {
        /* 돌리지 못하는 기기: 휴대폰을 옆으로 돌리면 된다 */
      }
    } else v.webkitEnterFullscreen?.()
  }

  return (
    <div
      className={`vid${tall ? ' tall' : ''}${bar ? '' : ' quiet'}`}
      role="dialog"
      aria-modal="true"
      aria-label={`${title} ${tall ? '쇼츠' : '영상'}`}
      tabIndex={-1}
      ref={box}
      onKeyDown={keys}
      onPointerDown={() => setTouched((k) => k + 1)}
      onPointerMove={(e) => e.pointerType === 'mouse' && setTouched((k) => k + 1)}
    >
      <header>
        <button onClick={onClose}>
          <Icon name={alone ? 'close' : 'back'} />
          {alone ? '창 닫기' : '앨범으로'}
        </button>
        <h2>{title}</h2>
        <div>
          {video.list.length > 1 && (
            <button onClick={video.choose}>
              <Icon name="list" />
              영상 목록
            </button>
          )}
          {!alone && (
            <button className={video.list.length > 1 ? 'slim' : undefined} onClick={popOut} aria-label="새 창으로" title="새 창으로">
              <Icon name="window" />
              <span>새 창으로</span>
            </button>
          )}
        </div>
      </header>
      <div className="vid-stage">
        <video
          ref={el}
          src={src ?? undefined}
          poster={poster}
          controls={!!src && !tall}
          muted={mute}
          onClick={tall ? flip : undefined}
          controlsList="nodownload"
          playsInline
          preload="auto"
          onLoadedMetadata={(e) => {
            const at = seen.get(file) ?? 0
            if (at > 5 && at < e.currentTarget.duration - 5) e.currentTarget.currentTime = at
          }}
          onTimeUpdate={(e) => {
            const now = e.currentTarget.currentTime
            setNow(now)
            const before = seen.get(file) ?? 0
            seen.set(file, now)
            // 따로 뜬 창은 보던 곳을 주소에 적어 둔다: 앨범 쪽에서 읽고, 새로고침해도 이어진다
            if (alone && Math.floor(now / 2) !== Math.floor(before / 2)) history.replaceState(history.state, '', videoHash(video.id, n, now))
          }}
          onEnded={() => {
            seen.delete(file)
            if (alone) history.replaceState(history.state, '', videoHash(video.id, n, 0))
            setPlaying(false)
          }}
          onWaiting={() => setWait(true)}
          onCanPlay={() => setWait(false)}
          onPlaying={() => {
            setWait(false)
            setPlaying(true)
          }}
          onPause={() => setPlaying(false)}
          onError={() => {
            if (whole) setError(true)
            else if (src) setMust(true)
          }}
        />
        {error ? (
          <div className="vid-say" role="alert">
            <p>영상을 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.</p>
            <button onClick={onClose}>{alone ? '창 닫기' : '앨범으로 돌아가기'}</button>
          </div>
        ) : (
          wait && (
            <div className="vid-say" role="status">
              <p>영상을 불러오는 중{need && !whole ? ` ${Math.round((got / size) * 100)}%` : '…'}</p>
            </div>
          )
        )}
      </div>
      {blocked && (
        <p className="vid-note" role="alert">
          새 창이 막혔습니다. 브라우저에서 이 사이트의 팝업을 허용해 주세요.
        </p>
      )}
      {tall ? (
        <>
          {!playing && !wait && !error && (
            <button className="vid-big" onClick={flip} aria-label="재생">
              <Icon name="play" />
            </button>
          )}
          <div className="vid-ctl">
            <div className="vid-time">
              <input
                type="range"
                min={0}
                max={seconds}
                step={0.1}
                value={Math.min(now, seconds)}
                style={{ '--at': `${(Math.min(now, seconds) / seconds) * 100}%` } as CSSProperties}
                aria-label="보는 곳"
                aria-valuetext={`${clock(now)} / ${clock(seconds)}`}
                onChange={(e) => seek(Number(e.target.value))}
              />
              <span>
                {clock(now)} / {clock(seconds)}
              </span>
            </div>
            <div className="vid-btns">
              <button onClick={flip} disabled={!src}>
                <Icon name={playing ? 'pause' : 'play'} />
                {playing ? '일시정지' : '재생'}
              </button>
              <button onClick={() => setMute(!mute)} aria-pressed={mute}>
                <Icon name={mute ? 'silent' : 'sound'} />
                {mute ? '소리 켜기' : '소리 끄기'}
              </button>
            </div>
          </div>
          <i className="vid-line" style={{ width: `${(Math.min(now, seconds) / seconds) * 100}%` }} />
        </>
      ) : (
        <button className="vid-large" onClick={large} disabled={!src}>
          <Icon name="expand" />
          가로로 크게 보기
        </button>
      )}
    </div>
  )
}
