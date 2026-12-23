import { useCallback, useEffect, useMemo, useState } from 'react'
import { BundleView } from './BundleView'
import { Library } from './Library'
import { Reader } from './Reader'
import { useShares } from './Share'
import { SharedView } from './SharedView'
import { makeFakeDrive } from './devFakeDrive'
import { DriveSource, makeSource } from './sources'
import type { LibraryIndex } from './types'

function useHash() {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const on = () => setHash(location.hash)
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return hash
}

export default function App() {
  const hash = useHash()
  // 공유 링크(#/s/<폴더ID>)는 로그인 없이 그 앨범 한 권만
  const s = hash.match(/^#\/s\/([^/?]+)(?:\/(\d+))?/)
  if (s) return <SharedView key={s[1]} id={decodeURIComponent(s[1])} startPage={s[2] ? Number(s[2]) : 0} />
  // 공유 묶음(#/b/<파일ID>[/a/<폴더ID>[/<쪽>]]): 고른 앨범 여러 권만
  const b = hash.match(/^#\/b\/([^/?]+)(?:\/a\/([^/?]+)(?:\/(\d+))?)?/)
  if (b)
    return (
      <BundleView
        key={b[1]}
        id={decodeURIComponent(b[1])}
        albumId={b[2] ? decodeURIComponent(b[2]) : null}
        startPage={b[3] ? Number(b[3]) : 0}
      />
    )
  return <OwnerApp hash={hash} />
}

function OwnerApp({ hash }: { hash: string }) {
  const source = useMemo(() => makeSource(), [])
  const drive = source instanceof DriveSource ? source : null
  const [signedIn, setSignedIn] = useState(drive ? drive.signedIn : true)
  const [index, setIndex] = useState<LibraryIndex | null>(null)
  const [error, setError] = useState<string | null>(null)
  // 개발용: ?local&fakeshare 이면 메모리 안의 가짜 Drive 로 공유 화면을 시험한다 (배포판에서는 빠짐)
  const fake = useMemo(
    () => (import.meta.env.DEV && new URLSearchParams(location.search).has('fakeshare') ? makeFakeDrive() : null),
    [],
  )
  const shares = useShares(fake ?? (signedIn ? drive : null), index?.albums)

  const load = useCallback(async () => {
    try {
      setError(null)
      setIndex(await source.json<LibraryIndex>('albums.json'))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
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
      <div className="center-msg">
        <h1>여행 서재</h1>
        <p>Google OAuth 클라이언트 ID(VITE_GOOGLE_CLIENT_ID)가 설정되지 않았습니다.</p>
      </div>
    )
  }

  if (!signedIn) {
    return (
      <div className="center-msg signin">
        <p className="eyebrow">TRAVEL LIBRARY</p>
        <h1>여행 서재</h1>
        <p>사진책은 본인의 Google Drive 에 보관되어 있습니다.</p>
        <button
          className="btn primary"
          onClick={async () => {
            try {
              await drive!.signIn(true)
              setSignedIn(true)
            } catch (e) {
              setError(e instanceof Error ? e.message : String(e))
            }
          }}
        >
          Google 계정으로 열기
        </button>
        {error && <p className="error">{error}</p>}
      </div>
    )
  }

  const m = hash.match(/^#\/album\/([^/?]+)(?:\/(\d+))?/)
  if (m && index) {
    const summary = index.albums.find((a) => a.id === decodeURIComponent(m[1]))
    if (summary)
      return <Reader key={summary.id} source={source} summary={summary} startPage={m[2] ? Number(m[2]) : 0} shares={shares} />
  }
  return (
    <Library
      source={source}
      shares={shares}
      index={index}
      error={error}
      onReload={load}
      onSignOut={
        drive
          ? () => {
              drive.signOut()
              setSignedIn(false)
            }
          : undefined
      }
    />
  )
}
