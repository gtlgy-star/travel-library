import { useEffect, useState } from 'react'
import { Dialog } from './Dialog'
import { undoUntil, type Removals } from './removals'
import type { Shares } from './Share'
import { period } from './Shelf'
import type { Source } from './sources'
import type { Album, AlbumSummary } from './types'

/** 지우기 전 마지막 확인: 무엇이 지워지는지 보이고, 확인 칸을 눌러야 지우기 단추가 켜진다 */
export function RemoveDialog({
  source,
  album,
  shares,
  removals,
  onClose,
  onDone,
}: {
  source: Source
  album: AlbumSummary
  shares: Shares
  removals: Removals
  onClose: () => void
  onDone: () => void
}) {
  const [sure, setSure] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [cover, setCover] = useState<string | null>(null)
  const [total, setTotal] = useState<number | null>(null) // 앨범에 안 실린 것까지 이 앨범의 사진 수
  useEffect(() => {
    let live = true
    source.image(album.cover).then((u) => live && setCover(u)).catch(() => {})
    source.json<Album>(`${album.folder}/album.json`).then((a) => live && setTotal(a.stats.photos_total)).catch(() => {})
    return () => {
      live = false
    }
  }, [source, album])

  const fid = shares.folderOf(album)
  const shared = shares.isOn(album) || shares.bundles?.some((b) => fid && b.folders.includes(fid))

  const remove = async () => {
    setBusy(true)
    setError(null)
    try {
      await shares.dropAlbum(album)
      await removals.add(album)
      onDone()
    } catch {
      setError(`지우지 못했습니다. 앨범은 그대로 있습니다.${shared ? ' 공유는 꺼졌을 수 있습니다.' : ''} 인터넷 연결을 확인하고 다시 눌러 주세요.`)
      setBusy(false)
    }
  }

  return (
    <Dialog
      title="이 앨범을 지울까요?"
      locked={busy}
      onClose={onClose}
      actions={
        <>
          <button className="btn danger" disabled={!sure || busy} onClick={remove}>
            {busy ? '지우는 중…' : '앨범 지우기'}
          </button>
          <button className="btn primary" disabled={busy} onClick={onClose}>
            지우지 않기
          </button>
        </>
      }
    >
      <div className="rm-album">
        {cover ? <img src={cover} alt="" /> : <span />}
        <p>
          <strong>{album.title}</strong>
          {album.year}년 {period(album)}
        </p>
      </div>
      <ul className="rm-list">
        <li>서재와 Google Drive에서 앨범이 사라집니다.</li>
        <li>
          OneDrive에 있는 이 앨범의 사진{total ? ` ${total}장` : ''}도 휴지통으로 갑니다. 앨범에 실리지 않은 사진까지 모두입니다.
        </li>
        {shared && <li>공유 중인 앨범입니다. 받은 분도 바로 볼 수 없게 됩니다.</li>}
      </ul>
      <p className="out-note dim">하루 안에는 서재에서 되돌릴 수 있습니다.{shared && ' 공유는 다시 켜야 합니다.'}</p>
      <label className="rm-sure">
        <input type="checkbox" checked={sure} disabled={busy} onChange={(e) => setSure(e.target.checked)} />
        <span>OneDrive 사진까지 지워지는 것을 확인했습니다</span>
      </label>
      {error && <p className="out-error">{error}</p>}
    </Dialog>
  )
}

/** 지운 앨범마다 한 줄: 되돌릴 수 있는 때와 되돌리기 */
export function RemovalNotes({ removals }: { removals: Removals }) {
  if (!removals.list.length && !removals.error) return null
  const when = (d: Date) => d.toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' })
  return (
    <div className="rm-notes" role="status">
      {removals.list.map((r) => {
        const until = undoUntil(r)
        return (
          <div key={r.id}>
            <p>
              <strong>‘{r.title}’</strong> 앨범을 지웠습니다.{' '}
              {r.started ? '정리하는 중입니다.' : until > new Date() ? `${when(until)}까지 되돌릴 수 있습니다.` : 'PC가 켜져 있으면 한 시간 안에 정리됩니다.'}
            </p>
            {!r.started && (
              <button className="link-btn" disabled={removals.busy} onClick={() => removals.undo(r.id).catch(() => {})}>
                되돌리기
              </button>
            )}
          </div>
        )
      })}
      {removals.error && <p className="error">{removals.error}</p>}
    </div>
  )
}
