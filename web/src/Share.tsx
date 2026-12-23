import { useCallback, useEffect, useState } from 'react'
import type { DriveSource } from './sources'
import type { AlbumSummary } from './types'

/**
 * 앨범 공유 (본인만).
 * 스위치를 켜면 그 앨범 폴더 하나에만 '링크가 있는 사람 보기' 권한을 건다. 끄면 바로 지운다.
 * 폴더에 건 권한이라 앨범을 고쳐 다시 올려도 같은 링크로 새 내용이 보인다.
 */

export interface Shares {
  /** 앨범 id → 공유 상태 (undefined: 아직 모름) */
  isOn(a: AlbumSummary): boolean | undefined
  busy(a: AlbumSummary): boolean
  toggle(a: AlbumSummary): Promise<boolean>
  link(a: AlbumSummary): Promise<string>
  error: string | null
}

export function shareUrl(folderId: string) {
  return `${location.origin}${location.pathname}#/s/${folderId}`
}

export function useShares(drive: DriveSource | null, albums: AlbumSummary[] | undefined): Shares | null {
  const [ids, setIds] = useState<Record<string, string>>({})
  const [on, setOn] = useState<Set<string> | null>(null)
  const [busy, setBusy] = useState<Set<string>>(new Set())
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!drive || !albums) return
    let live = true
    ;(async () => {
      try {
        const [shared, pairs] = await Promise.all([
          drive.sharedFolders(),
          Promise.all(albums.map(async (a) => [a.id, await drive.folderId(a.folder).catch(() => '')] as const)),
        ])
        if (!live) return
        setIds(Object.fromEntries(pairs.filter(([, f]) => f)))
        setOn(shared)
      } catch (e) {
        if (live) setError(`공유 상태를 확인하지 못했습니다: ${(e as Error).message}`)
      }
    })()
    return () => {
      live = false
    }
  }, [drive, albums])

  const idOf = useCallback(
    async (a: AlbumSummary) => ids[a.id] || (drive ? await drive.folderId(a.folder) : ''),
    [ids, drive],
  )

  const toggle = useCallback(
    async (a: AlbumSummary) => {
      if (!drive) return false
      const fid = await idOf(a)
      const next = !(on?.has(fid) ?? false)
      setBusy((b) => new Set(b).add(a.id))
      setError(null)
      try {
        await drive.setShared(fid, next)
        setOn((s) => {
          const n = new Set(s ?? [])
          if (next) n.add(fid)
          else n.delete(fid)
          return n
        })
        return next
      } catch (e) {
        setError(`공유를 ${next ? '켜지' : '끄지'} 못했습니다: ${(e as Error).message}`)
        throw e
      } finally {
        setBusy((b) => {
          const n = new Set(b)
          n.delete(a.id)
          return n
        })
      }
    },
    [drive, idOf, on],
  )

  if (!drive) return null
  return {
    isOn: (a) => (on && ids[a.id] ? on.has(ids[a.id]) : undefined),
    busy: (a) => busy.has(a.id),
    toggle,
    link: async (a) => shareUrl(await idOf(a)),
    error,
  }
}

/** 공유 스위치 + 켜면 링크 창 */
export function ShareSwitch({ shares, album, compact }: { shares: Shares; album: AlbumSummary; compact?: boolean }) {
  const [dlg, setDlg] = useState<string | null>(null)
  const state = shares.isOn(album)
  const busy = shares.busy(album)

  const flip = async () => {
    try {
      const now = await shares.toggle(album)
      if (now) setDlg(await shares.link(album))
    } catch {
      /* 오류 문장은 shares.error 로 보인다 */
    }
  }

  return (
    <div className={`share-row${compact ? ' compact' : ''}`} onClick={(e) => e.stopPropagation()}>
      <button
        className={`switch${state ? ' on' : ''}`}
        role="switch"
        aria-checked={!!state}
        disabled={busy || state === undefined}
        onClick={flip}
        title={state ? '공유 끄기 (링크가 바로 막힙니다)' : '이 앨범만 링크로 공유'}
      >
        <span className="knob" />
      </button>
      <span className="share-text">{busy ? '바꾸는 중…' : state ? '공유 중' : '공유'}</span>
      {state && !busy && (
        <button className="link-btn" onClick={async () => setDlg(await shares.link(album))}>
          링크
        </button>
      )}
      {dlg && <ShareDialog title={album.title} year={album.start.slice(0, 4)} url={dlg} onClose={() => setDlg(null)} />}
    </div>
  )
}

function ShareDialog({ title, year, url, onClose }: { title: string; year: string; url: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false)
  // 카톡 미리보기 카드는 모든 앨범이 같으므로, 앨범 이름은 보내는 글에 함께 넣는다
  const message = `${year} ${title} 앨범 함께 보기`
  const canShare = typeof navigator.share === 'function'

  useEffect(() => {
    const on = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [onClose])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${message}\n${url}`)
    } catch {
      const t = document.createElement('textarea')
      t.value = `${message}\n${url}`
      document.body.appendChild(t)
      t.select()
      document.execCommand('copy')
      t.remove()
    }
    setCopied(true)
  }

  return (
    <div className="out-backdrop" onClick={onClose}>
      <div className="out-dlg" role="dialog" aria-label="공유 링크" onClick={(e) => e.stopPropagation()}>
        <div className="out-head">
          <h3>공유 링크</h3>
          <button className="out-x" onClick={onClose} aria-label="닫기">
            ×
          </button>
        </div>
        <div className="out-body">
        <p className="out-note dim" style={{ marginTop: 0 }}>
          ‘{title}’ 한 권만 볼 수 있는 링크입니다. 받은 사람은 로그인 없이 넘겨 보고, PDF 저장·인쇄도 할 수 있습니다.
        </p>
        <div className="share-msg">
          <strong>{message}</strong>
          <span>{url}</span>
        </div>
        </div>
        <div className="out-actions">
          {canShare && (
            <button
              className="btn ghost"
              onClick={() => navigator.share({ title: message, text: message, url }).catch(() => {})}
            >
              카톡 등으로 보내기
            </button>
          )}
          <button className="btn primary" onClick={copy}>
            {copied ? '복사했어요 ✓' : '글과 링크 복사'}
          </button>
        </div>
        <p className="out-note dim share-foot">스위치를 끄면 이 링크는 바로 막힙니다. 다시 켜면 같은 링크가 다시 열립니다.</p>
      </div>
    </div>
  )
}
