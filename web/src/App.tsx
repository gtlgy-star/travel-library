import { useCallback, useEffect, useMemo, useState } from 'react'
import { BundleView } from './BundleView'
import { ClipList } from './ClipList'
import { forgetRemovals, useRemovals } from './removals'
import { forgetFavorites, useFavorites } from './favorites'
import { Brand, Library, ThemeButton } from './Library'
import { LockedView } from './LockedView'
import { Notice } from './Notice'
import { AlbumViewer, type ViewerProps } from './PhoneViewer'
import { useShares } from './Share'
import { SharedView } from './SharedView'
import { makeFakeDrive } from './devFakeDrive'
import { DriveSource, makeSource } from './sources'
import { BRAND, Mem } from './theme'
import type { AlbumSummary, LibraryIndex } from './types'
import { loadVideos, useVideo, type Videos } from './video'
import { VideoPage } from './VideoPage'
import { VideoPlayer } from './VideoPlayer'

function useHash() {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const on = () => setHash(location.hash)
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return hash
}

/** 개발용(로컬 미리보기): 비밀번호 없이 공유 화면을 바로 본다. 배포판에서는 쓰이지 않는다 */
function openOld(hash: string) {
  const [, kind, id, rest = ''] = hash.match(/^#\/([sb])\/([^/?]+)(.*)/) ?? []
  if (!id) return null
  if (kind === 's') return <SharedView key={id} id={decodeURIComponent(id)} startPage={Number(rest.match(/^\/(\d+)/)?.[1] ?? 0)} />
  const a = rest.match(/^\/a\/([^/?]+)(?:\/(\d+))?/)
  return <BundleView key={id} id={decodeURIComponent(id)} albumId={a ? decodeURIComponent(a[1]) : null} startPage={Number(a?.[2] ?? 0)} />
}

export default function App() {
  const hash = useHash()
  // 비밀번호가 있는 공유 링크(#/p/<글자>[/a/<앨범>][/<쪽>]): 한 권이거나 묶음
  const p = hash.match(/^#\/p\/([\w-]+)(?:\/a\/([^/?]+))?(?:\/(\d+))?/)
  if (p) return <LockedView key={p[1]} token={p[1]} albumId={p[2] ? decodeURIComponent(p[2]) : null} startPage={p[3] ? Number(p[3]) : 0} />
  // 비밀번호가 없던 때의 공유 링크(#/s/<폴더ID>, #/b/<파일ID>)는 열지 않는다
  if (/^#\/[sb]\//.test(hash)) {
    const old = import.meta.env.DEV && new URLSearchParams(location.search).has('local') ? openOld(hash) : null
    return (
      old ?? (
        <Notice title="새 링크가 필요합니다">
          <p>
            이제 앨범은 비밀번호가 있는 링크로만 열립니다.
            <br />
            보낸 분에게 새 링크를 부탁해 주세요.
          </p>
        </Notice>
      )
    )
  }
  return <OwnerApp hash={hash} />
}

/** 내 서재의 앨범: 영상이 있으면 앨범 위에 띄워 보여 준다 */
function OwnerAlbum({ videos, ...props }: ViewerProps & { summary: AlbumSummary; videos: Videos }) {
  const video = useVideo(props.source, props.summary.id, videos[props.summary.id])
  return (
    <>
      <AlbumViewer {...props} video={video} />
      {video && video.at !== null && (
        <VideoPlayer key={video.at} source={props.source} title={props.summary.title} video={video} n={video.at} onClose={video.close} />
      )}
      {video?.choosing && <ClipList video={video} onClose={video.close} />}
    </>
  )
}

const NONE: Videos = {}
const SHELF = { href: '#/', label: '서재' }

function OwnerApp({ hash }: { hash: string }) {
  const source = useMemo(() => makeSource(), [])
  const drive = source instanceof DriveSource ? source : null
  const [signedIn, setSignedIn] = useState(drive ? drive.signedIn : true)
  const [full, setIndex] = useState<LibraryIndex | null>(null)
  const [films, setVideos] = useState<Videos | null>(null) // 아직 읽지 않았으면 null
  const videos = films ?? NONE
  const [error, setError] = useState<string | null>(null)
  // 개발용: ?local&fakeshare 이면 메모리 안의 가짜 Drive 로 공유 화면을 시험한다 (배포판에서는 빠짐)
  const fake = useMemo(
    () => (import.meta.env.DEV && new URLSearchParams(location.search).has('fakeshare') ? makeFakeDrive() : null),
    [],
  )
  const removals = useRemovals(fake ?? (signedIn ? drive : null), full)
  // 지우기로 한 앨범은 정리되기 전에도 서재에서 보이지 않는다
  const index = useMemo(() => full && { ...full, albums: full.albums.filter((a) => !removals?.ids.has(a.id)) }, [full, removals?.ids])
  const shares = useShares(fake ?? (signedIn ? drive : null), index?.albums)

  const favorites = useFavorites(fake ?? (signedIn ? drive : null))

  // 묶음·공유 화면을 보다 돌아와도 탭 이름은 브랜드로
  useEffect(() => {
    document.title = BRAND
  }, [])

  const load = useCallback(async () => {
    try {
      setError(null)
      const list = await source.json<LibraryIndex>('albums.json')
      if (!drive || drive.signedIn) setIndex(list) // 받는 사이 로그아웃했으면 버린다
      loadVideos(source).then(setVideos)
    } catch (e) {
      console.warn(e)
      setError('서재를 불러오지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.')
      if (drive && !drive.signedIn) setSignedIn(false)
    }
  }, [source, drive])

  useEffect(() => {
    if (signedIn) load()
  }, [signedIn, load])

  // 서재를 열어 둔 동안 새 앨범 자동 반영 (10분마다, 창이 보일 때)
  useEffect(() => {
    if (!signedIn) return
    const t = setInterval(() => document.visibilityState === 'visible' && load(), 10 * 60_000)
    return () => clearInterval(t)
  }, [signedIn, load])

  if (drive && !import.meta.env.VITE_GOOGLE_CLIENT_ID) {
    return (
      <Notice title="설정이 필요합니다">
        <p>Google OAuth 클라이언트 ID(VITE_GOOGLE_CLIENT_ID)가 설정되지 않았습니다.</p>
      </Notice>
    )
  }

  if (!signedIn) {
    return (
      <Mem>
      <div className="door">
        <ThemeButton />
        <Brand />
        <p>앨범은 본인의 Google Drive에 보관되어 있습니다.</p>
        <button
          className="open"
          onClick={async () => {
            try {
              await drive!.signIn(true)
              setSignedIn(true)
            } catch (e) {
              console.warn(e)
              setError('로그인하지 못했습니다. 팝업이 막혔는지 확인하고 다시 눌러 주세요.')
            }
          }}
        >
          Google 계정으로 열기
        </button>
        {error && <p className="error">{error}</p>}
      </div>
      </Mem>
    )
  }

  const v = hash.match(/^#\/video\/([^/?]+)(?:\/(\d+))?(?:\/(\d+))?/)
  if (v) {
    const summary = index?.albums.find((a) => a.id === decodeURIComponent(v[1]))
    if (summary && films) return <VideoPage key={summary.id} source={source} summary={summary} list={films[summary.id]} n={Number(v[3] ?? 0)} start={Number(v[2] ?? 0)} />
    if (summary || (!index && !error))
      return (
        <div className="vid">
          <div className="vid-say" role="status">
            <p>영상을 불러오는 중…</p>
          </div>
        </div>
      )
  }
  const m = hash.match(/^#\/album\/([^/?]+)(?:\/(\d+))?/)
  if (m && index) {
    const summary = index.albums.find((a) => a.id === decodeURIComponent(m[1]))
    if (summary)
      return (
        <OwnerAlbum
          videos={videos}
          key={summary.id}
          source={source}
          summary={summary}
          startPage={m[2] ? Number(m[2]) : 0}
          shares={shares}
          back={SHELF}
        />
      )
  }
  return (
    <Mem>
    <Library
      source={source}
      shares={shares}
      favorites={favorites}
      removals={removals}
      index={index}
      videos={videos}
      error={error}
      onReload={load}
      onSignOut={
        drive
          ? () => {
              drive.signOut()
              forgetFavorites()
              forgetRemovals()
              setIndex(null)
              setVideos(null)
              setError(null)
              setSignedIn(false)
            }
          : undefined
      }
    />
    </Mem>
  )
}
