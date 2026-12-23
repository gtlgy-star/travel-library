import { useEffect, useMemo, useState } from 'react'
import { Reader } from './Reader'
import type { BundleAlbum, BundleDoc } from './Share'
import { fetchBundle, makeSharedSource, type Source } from './sources'
import type { Album, AlbumSummary } from './types'

/**
 * 공유 묶음 링크(#/b/<파일ID>)로 연 화면 (로그인 없음).
 * 묶음에 든 앨범만 작은 서재처럼 보여 주고, 누르면 그 앨범을 연다 (#/b/<파일ID>/a/<폴더ID>/<쪽>).
 */
export function BundleView({ id, albumId, startPage }: { id: string; albumId: string | null; startPage: number }) {
  const [doc, setDoc] = useState<BundleDoc | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetchBundle<BundleDoc>(id)
      .then((d) => {
        document.title = `${d.name} — 여행 사진책`
        setDoc(d)
      })
      .catch((e) => setError(String(e?.message ?? e)))
  }, [id])

  if (error) return <Failed error={error} />
  if (!doc) return <p className="dim pad">사진책을 꺼내는 중…</p>
  const base = `#/b/${encodeURIComponent(id)}`
  if (albumId) {
    const item = doc.albums.find((a) => a.folderId === albumId)
    if (!item) return <Failed error="공유가 끝났거나 없는 앨범입니다" />
    return <BundleAlbumReader key={albumId} base={base} item={item} startPage={startPage} />
  }
  return <BundleShelfView doc={doc} base={base} />
}

function Failed({ error }: { error: string }) {
  return (
    <div className="center-msg">
      <p className="eyebrow">TRAVEL PHOTOBOOK</p>
      <h1>앨범을 열 수 없습니다</h1>
      <p className="dim">
        {/Failed to fetch|NetworkError|Load failed/i.test(error)
          ? 'Google 이 잠시 연결을 막았거나 인터넷이 끊겼습니다. 몇 분 뒤 다시 열어 주세요.'
          : /공유|없는 파일|Drive 오류 40[34]/.test(error)
            ? '공유가 끝났거나 주소가 잘못된 링크입니다.'
            : error}
      </p>
    </div>
  )
}

function period(a: string, b: string) {
  const [y1, m1, d1] = a.split('-').map(Number)
  const [, m2, d2] = b.split('-').map(Number)
  return a === b ? `${y1}. ${m1}. ${d1}` : `${y1}. ${m1}. ${d1} — ${m2}. ${d2}`
}

function BundleShelfView({ doc, base }: { doc: BundleDoc; base: string }) {
  return (
    <div className="library shared-shelf">
      <header className="lib-head">
        <div>
          <p className="eyebrow">TRAVEL LIBRARY</p>
          <h1>{doc.name}</h1>
          <p className="dim">사진책 {doc.albums.length}권 · 표지를 누르면 펼쳐집니다</p>
        </div>
      </header>
      <div className="grid">
        {doc.albums.map((a) => (
          <SharedCover key={a.folderId} item={a} href={`${base}/a/${encodeURIComponent(a.folderId)}`} />
        ))}
      </div>
    </div>
  )
}

function useSource(folderId: string): Source | null {
  return useMemo(() => {
    try {
      return makeSharedSource(folderId)
    } catch {
      return null
    }
  }, [folderId])
}

function SharedCover({ item, href }: { item: BundleAlbum; href: string }) {
  const source = useSource(item.folderId)
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    source
      ?.image(item.cover)
      .then((u) => alive && setUrl(u))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [source, item.cover])
  return (
    <div className="card-box">
      <a className="card" href={href}>
        <div className="cover">{url ? <img src={url} alt="" /> : <div className="cover-ph" />}</div>
        <div className="card-text">
          <h3>{item.title}</h3>
          <p>{period(item.start, item.end)}</p>
          {item.regions.length > 0 && <p className="dim">{item.regions.join(' · ')}</p>}
        </div>
      </a>
    </div>
  )
}

function BundleAlbumReader({ base, item, startPage }: { base: string; item: BundleAlbum; startPage: number }) {
  const source = useSource(item.folderId)
  const [summary, setSummary] = useState<AlbumSummary | null>(null)
  const [error, setError] = useState<string | null>(source ? null : '공유 보기 설정이 없습니다')
  const back = useMemo(() => ({ href: base, label: '목록' }), [base])

  useEffect(() => {
    source
      ?.json<Album>('album.json')
      .then((a) =>
        setSummary({
          id: a.id,
          title: a.title,
          start: a.start,
          end: a.end,
          year: a.year,
          regions: a.regions,
          folder: '.',
          cover: a.cover,
          page_count: a.page_count,
          pdf: a.pdf,
          photos: a.photos.length,
          version: 0,
          updated_at: '',
        }),
      )
      .catch((e) => setError(String(e?.message ?? e)))
  }, [source])

  if (error) return <Failed error={error} />
  if (!summary || !source) return <p className="dim pad">사진책을 펼치는 중…</p>
  return (
    <Reader
      source={source}
      summary={summary}
      startPage={startPage}
      sharedId={`${base}/a/${encodeURIComponent(item.folderId)}`}
      back={back}
    />
  )
}
