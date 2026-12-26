import { useEffect, useRef, useState } from 'react'
import { Icon } from './Icons'
import type { Source } from './sources'
import { useModal } from './useModal'
import { VIDEO_DIR, type AlbumVideo } from './video'
import './video.css'

const seen = new Map<string, number>() // 닫았다 다시 열면 보던 곳부터 (이 화면을 여는 동안만)

type Full = HTMLVideoElement & { webkitEnterFullscreen?: () => void }

/** 영상 보기: 앨범 위에 뜨는 화면. 닫으면 보던 쪽으로 돌아간다 */
export function VideoPlayer({ source, title, video, onClose }: { source: Source; title: string; video: AlbumVideo; onClose: () => void }) {
  const box = useModal(onClose)
  const el = useRef<HTMLVideoElement>(null)
  const { file, size } = video.info
  const [whole, setWhole] = useState<string | null>(null) // 전체를 받은 경우의 주소
  const [must, setMust] = useState(false) // 바로 재생이 안 되어 전체를 받아야 함
  const [got, setGot] = useState(0)
  const [error, setError] = useState(false)
  const [wait, setWait] = useState(true)
  const [playing, setPlaying] = useState(false)
  const [bar, setBar] = useState(true)
  const [touched, setTouched] = useState(0)
  const need = must || video.url === ''
  const src = whole ?? (need ? null : video.url)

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
      className={`vid${bar ? '' : ' quiet'}`}
      role="dialog"
      aria-modal="true"
      aria-label={`${title} 영상`}
      tabIndex={-1}
      ref={box}
      onPointerDown={() => setTouched((n) => n + 1)}
      onPointerMove={(e) => e.pointerType === 'mouse' && setTouched((n) => n + 1)}
    >
      <header>
        <button onClick={onClose}>
          <Icon name="back" />
          앨범으로
        </button>
        <h2>{title}</h2>
      </header>
      <div className="vid-stage">
        <video
          ref={el}
          src={src ?? undefined}
          poster={video.poster ?? undefined}
          controls={!!src}
          controlsList="nodownload"
          playsInline
          preload="auto"
          onLoadedMetadata={(e) => {
            const at = seen.get(file) ?? 0
            if (at > 5 && at < e.currentTarget.duration - 5) e.currentTarget.currentTime = at
          }}
          onTimeUpdate={(e) => seen.set(file, e.currentTarget.currentTime)}
          onEnded={() => {
            seen.delete(file)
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
            <button onClick={onClose}>앨범으로 돌아가기</button>
          </div>
        ) : (
          wait && (
            <div className="vid-say" role="status">
              <p>영상을 불러오는 중{need && !whole ? ` ${Math.round((got / size) * 100)}%` : '…'}</p>
            </div>
          )
        )}
      </div>
      <button className="vid-large" onClick={large} disabled={!src}>
        <Icon name="expand" />
        가로로 크게 보기
      </button>
    </div>
  )
}
