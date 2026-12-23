import { useCallback, useEffect, useMemo, useState } from 'react'
import { Library } from './Library'
import { Reader } from './Reader'
import { useShares } from './Share'
import { SharedView } from './SharedView'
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
  return <OwnerApp hash={hash} />
}

function OwnerApp({ hash }: { hash: string }) {
  const source = useMemo(() => makeSource(), [])
  const drive = source instanceof DriveSource ? source : null
  const [signedIn, setSignedIn] = useState(drive ? drive.signedIn : true)
  const [index, setIndex] = useState<LibraryIndex | null>(null)
  const [error, setError] = useState<string | null>(null)
  const shares = useShares(signedIn ? drive : null, index?.albums)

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
