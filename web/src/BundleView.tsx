import { useEffect, useMemo, useState } from 'react'
import { BetaChip, Maker } from './About'
import { BrandMark } from './BrandMark'
import { ThemeButton } from './Library'
import { Failed, Notice } from './Notice'
import type { BundleAlbum, BundleDoc } from './Share'
import { SharedView, type Watch } from './SharedView'
import { Book, period } from './Shelf'
import { GONE } from './publicDrive'
import { fetchBundle, makeSharedSource, type Source } from './sources'
import { Mem } from './theme'
import type { AlbumSummary } from './types'

/**
 * 공유 묶음 링크(#/b/<파일ID>)로 연 화면 (로그인 없음).
 * 묶음에 든 앨범만 작은 서재처럼 보여 주고, 누르면 그 앨범을 연다 (#/b/<파일ID>/a/<폴더ID>/<쪽>).
 */
export function BundleView({
  id,
  albumId,
  startPage,
  watch,
  locked,
}: {
  id: string
  albumId: string | null
  startPage: number
  watch?: Watch
  /** 비밀번호 링크로 열었을 때의 주소 앞부분. 주소에 폴더 ID 가 그대로 보이지 않게 끝 8글자만 쓴다 */
  locked?: string
}) {
  const [doc, setDoc] = useState<BundleDoc | null>(null)
  const [error, setError] = useState<string | null>(null)
  const base = locked ?? `#/b/${encodeURIComponent(id)}`
  const keyOf = (folderId: string) => (locked ? folderId.slice(-8) : folderId)
  const back = useMemo(() => ({ href: base, label: '목록' }), [base])

  useEffect(() => {
    fetchBundle<BundleDoc>(id, () => setError(GONE))
      .then((d) => {
        document.title = `${d.name} — MEMORIDAM`
        setDoc(d)
      })
      .catch((e) => setError(String(e?.message ?? e)))
  }, [id])

  if (error) return <Failed error={error} />
  if (!doc)
    return (
      <Notice>
        <p>앨범을 꺼내는 중…</p>
      </Notice>
    )
  if (albumId) {
    const album = doc.albums.find((a) => keyOf(a.folderId) === albumId)
    if (!album) return <Failed error="공유가 끝났거나 없는 앨범입니다" />
    return <SharedView key={albumId} id={album.folderId} film={album.film} startPage={startPage} watch={watch} link={`${base}/a/${encodeURIComponent(albumId)}`} back={back} />
  }
  return (
    <Mem>
      <div className="mem-wrap">
        <header className="head">
          <span className="brand">
            <BrandMark slogan />
          </span>
          <div className="acts">
            <ThemeButton />
          </div>
        </header>
        <div className="set-title">
          <BetaChip />
          <h1>{doc.name}</h1>
          <p>앨범 {doc.albums.length}권 · 표지를 누르면 펼쳐집니다</p>
        </div>
        <div className="shelf3 set">
          {doc.albums.map((a) => (
            <SharedBook key={a.folderId} item={a} href={`${base}/a/${encodeURIComponent(keyOf(a.folderId))}`} />
          ))}
        </div>
        <Maker />
      </div>
    </Mem>
  )
}

/** 공유 보기 설정이 없을 때: 표지 없이 자리만 */
const blank: Pick<Source, 'image'> = { image: () => Promise.reject(new Error('공유 보기 설정이 없습니다')) }

function SharedBook({ item, href }: { item: BundleAlbum; href: string }) {
  const source = useMemo(() => {
    try {
      return makeSharedSource(item.folderId)
    } catch {
      return blank
    }
  }, [item.folderId])
  const album = { ...item, id: item.folderId } as unknown as AlbumSummary
  return (
    <div className="cell">
      <div className="put">
        <Book source={source} album={album} thick={[4, 8]} href={href} />
        <div className="board" />
      </div>
      <div className="cap">
        <h3>{item.title}</h3>
        <p>
          {item.year}년 {period(album)}
        </p>
      </div>
    </div>
  )
}
