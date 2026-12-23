import { useCallback, useEffect, useRef, useState } from 'react'
import type { DriveSource } from './sources'
import type { AlbumSummary } from './types'

/**
 * 앨범 공유 (본인만).
 *  - 한 권 공유: 스위치를 켜면 그 앨범 폴더에만 '링크가 있는 사람 보기' 권한을 건다. 끄면 바로 지운다.
 *  - 공유 묶음: 여러 권을 링크 하나로. Drive 'Travel Library/공유 묶음' 에 받는 사람용 목록 파일(JSON)을 두고
 *    그 파일과 묶인 앨범 폴더에 권한을 건다. 묶음을 고쳐도 같은 링크.
 * 폴더에 건 권한이라 앨범을 고쳐 다시 올려도 같은 링크로 새 내용이 보인다.
 * 앨범 폴더 권한은 '한 권 공유' 나 '켜진 묶음' 중 하나라도 쓰고 있으면 남기고, 아무도 안 쓸 때만 지운다.
 * 누가 쓰는지는 '공유 묶음/목록.json'(본인만 보는 파일)에 적어 둔다.
 */

const REGISTRY = '목록.json'

export interface BundleAlbum {
  folderId: string
  title: string
  year: number
  start: string
  end: string
  regions: string[]
  cover: string
  page_count: number
}
/** 받는 사람이 읽는 묶음 파일 */
export interface BundleDoc {
  schema: 1
  name: string
  albums: BundleAlbum[]
  updated_at: string
}
export interface BundleRec {
  id: string
  name: string
  folders: string[]
  on: boolean
}
interface Registry {
  schema: 1
  singles: string[]
  bundles: BundleRec[]
}

export interface Shares {
  /** 앨범 한 권 공유 상태 (undefined: 아직 모름) */
  isOn(a: AlbumSummary): boolean | undefined
  busy(a: AlbumSummary): boolean
  toggle(a: AlbumSummary): Promise<boolean>
  link(a: AlbumSummary): Promise<string>
  /** 공유 묶음 (null: 아직 모름) */
  bundles: BundleRec[] | null
  bundleBusy: boolean
  folderOf(a: AlbumSummary): string | undefined
  saveBundle(id: string | null, name: string, albums: AlbumSummary[]): Promise<string>
  setBundleOn(id: string, on: boolean): Promise<void>
  deleteBundle(id: string): Promise<void>
  error: string | null
}

export function shareUrl(folderId: string) {
  return `${location.origin}${location.pathname}#/s/${folderId}`
}
export function bundleUrl(fileId: string) {
  return `${location.origin}${location.pathname}#/b/${fileId}`
}

/** 자동 묶음 이름: '2025년 여행 앨범 3권' / '2023–2025년 여행 앨범 4권' */
export function autoBundleName(albums: AlbumSummary[]) {
  const ys = [...new Set(albums.map((a) => a.year))].sort()
  const y = ys.length === 1 ? `${ys[0]}년` : `${ys[0]}–${ys[ys.length - 1]}년`
  return `${y} 여행 앨범 ${albums.length}권`
}

export function useShares(drive: DriveSource | null, albums: AlbumSummary[] | undefined): Shares | null {
  const [ids, setIds] = useState<Record<string, string>>({})
  const [perm, setPerm] = useState<Set<string> | null>(null) // 실제로 링크 권한이 걸린 폴더
  const [reg, setReg] = useState<Registry | null>(null)
  const regRef = useRef<{ fileId: string; data: Registry } | null>(null)
  const permRef = useRef<Set<string>>(new Set())
  const [busy, setBusy] = useState<Set<string>>(new Set())
  const [bundleBusy, setBundleBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!drive || !albums) return
    let live = true
    ;(async () => {
      try {
        const [shared, pairs, dir] = await Promise.all([
          drive.sharedFolders(),
          Promise.all(albums.map(async (a) => [a.id, await drive.folderId(a.folder).catch(() => '')] as const)),
          drive.sharesFolder(),
        ])
        const idMap = Object.fromEntries(pairs.filter(([, f]) => f))
        let fileId = await drive.findFile(dir, REGISTRY)
        let data: Registry
        if (fileId) data = await drive.readJsonFile<Registry>(fileId)
        else {
          // 처음: 지금 공유가 켜진 앨범은 모두 '한 권 공유' 로 본다
          data = { schema: 1, singles: Object.values(idMap).filter((f) => shared.has(f)), bundles: [] }
          fileId = await drive.createJsonFile(dir, REGISTRY, data)
        }
        if (!live) return
        regRef.current = { fileId, data }
        permRef.current = shared
        setIds(idMap)
        setPerm(shared)
        setReg(data)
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

  const commit = useCallback(
    async (data: Registry) => {
      if (!drive || !regRef.current) return
      await drive.updateJsonFile(regRef.current.fileId, data)
      regRef.current = { ...regRef.current, data }
      setReg(data)
    },
    [drive],
  )

  /** 권한을 실제로 바꾼다 (이미 그 상태면 건너뜀) */
  const ensure = useCallback(
    async (fid: string, on: boolean) => {
      if (!drive || permRef.current.has(fid) === on) return
      await drive.setShared(fid, on)
      const n = new Set(permRef.current)
      if (on) n.add(fid)
      else n.delete(fid)
      permRef.current = n
      setPerm(n)
    },
    [drive],
  )

  /** 아무도 안 쓰는 폴더 권한만 지운다 */
  const release = useCallback(
    async (fids: string[], data: Registry) => {
      for (const f of fids) {
        const used = data.singles.includes(f) || data.bundles.some((b) => b.on && b.folders.includes(f))
        if (!used) await ensure(f, false)
      }
    },
    [ensure],
  )

  const toggle = useCallback(
    async (a: AlbumSummary) => {
      const cur = regRef.current?.data
      if (!drive || !cur) return false
      const fid = await idOf(a)
      const next = !cur.singles.includes(fid)
      setBusy((b) => new Set(b).add(a.id))
      setError(null)
      try {
        const data: Registry = { ...cur, singles: next ? [...cur.singles, fid] : cur.singles.filter((f) => f !== fid) }
        if (next) await ensure(fid, true)
        await commit(data)
        if (!next) await release([fid], data)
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
    [drive, idOf, ensure, commit, release],
  )

  const withBundle = useCallback(async <T,>(what: string, fn: () => Promise<T>): Promise<T> => {
    setBundleBusy(true)
    setError(null)
    try {
      return await fn()
    } catch (e) {
      setError(`묶음을 ${what} 못했습니다: ${(e as Error).message}`)
      throw e
    } finally {
      setBundleBusy(false)
    }
  }, [])

  const saveBundle = useCallback(
    (id: string | null, name: string, list: AlbumSummary[]) =>
      withBundle(id ? '저장하지' : '만들지', async () => {
        const cur = regRef.current?.data
        if (!drive || !cur) throw new Error('공유 상태를 아직 모릅니다')
        const items: BundleAlbum[] = []
        for (const a of [...list].sort((x, y) => x.start.localeCompare(y.start))) {
          const folderId = await idOf(a)
          items.push({
            folderId,
            title: a.title,
            year: a.year,
            start: a.start,
            end: a.end,
            regions: a.regions.slice(0, 4),
            cover: a.cover.startsWith(`${a.folder}/`) ? a.cover.slice(a.folder.length + 1) : 'cover.webp',
            page_count: a.page_count,
          })
        }
        const doc: BundleDoc = { schema: 1, name, albums: items, updated_at: new Date().toISOString() }
        const folders = items.map((i) => i.folderId)
        const old = id ? cur.bundles.find((b) => b.id === id) : undefined
        let fileId = id
        if (fileId) await drive.updateJsonFile(fileId, doc)
        else {
          fileId = await drive.createJsonFile(await drive.sharesFolder(), `${name}.json`, doc)
          await drive.setShared(fileId, true)
        }
        const on = old ? old.on : true
        if (on) for (const f of folders) await ensure(f, true)
        const rec: BundleRec = { id: fileId, name, folders, on }
        const data: Registry = {
          ...cur,
          bundles: old ? cur.bundles.map((b) => (b.id === id ? rec : b)) : [...cur.bundles, rec],
        }
        await commit(data)
        if (old) await release(old.folders.filter((f) => !folders.includes(f)), data)
        return bundleUrl(fileId)
      }),
    [drive, idOf, ensure, commit, release, withBundle],
  )

  const setBundleOn = useCallback(
    (id: string, on: boolean) =>
      withBundle(on ? '켜지' : '끄지', async () => {
        const cur = regRef.current?.data
        const b = cur?.bundles.find((x) => x.id === id)
        if (!drive || !cur || !b) return
        if (on) for (const f of b.folders) await ensure(f, true)
        await drive.setShared(id, on)
        const data: Registry = { ...cur, bundles: cur.bundles.map((x) => (x.id === id ? { ...x, on } : x)) }
        await commit(data)
        if (!on) await release(b.folders, data)
      }),
    [drive, ensure, commit, release, withBundle],
  )

  const deleteBundle = useCallback(
    (id: string) =>
      withBundle('지우지', async () => {
        const cur = regRef.current?.data
        const b = cur?.bundles.find((x) => x.id === id)
        if (!drive || !cur || !b) return
        await drive.deleteFile(id).catch((e) => {
          if (!String((e as Error).message).includes('404')) throw e
        })
        const data: Registry = { ...cur, bundles: cur.bundles.filter((x) => x.id !== id) }
        await commit(data)
        await release(b.folders, data)
      }),
    [drive, commit, release, withBundle],
  )

  if (!drive) return null
  return {
    isOn: (a) => (reg && perm && ids[a.id] ? reg.singles.includes(ids[a.id]) : undefined),
    busy: (a) => busy.has(a.id),
    toggle,
    link: async (a) => shareUrl(await idOf(a)),
    bundles: reg ? reg.bundles : null,
    bundleBusy,
    folderOf: (a) => ids[a.id],
    saveBundle,
    setBundleOn,
    deleteBundle,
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
      {dlg && (
        <ShareDialog
          message={`${album.start.slice(0, 4)} ${album.title} 앨범 함께 보기`}
          url={dlg}
          note={`‘${album.title}’ 한 권만 볼 수 있는 링크입니다. 받은 사람은 로그인 없이 넘겨 보고, PDF 저장·인쇄도 할 수 있습니다.`}
          foot="스위치를 끄면 이 링크는 바로 막힙니다. 다시 켜면 같은 링크가 다시 열립니다."
          onClose={() => setDlg(null)}
        />
      )}
    </div>
  )
}

export function ShareDialog({
  message,
  url,
  note,
  foot,
  onClose,
}: {
  message: string
  url: string
  note: string
  foot: string
  onClose: () => void
}) {
  const [copied, setCopied] = useState(false)
  // 카톡 미리보기 카드는 모든 앨범이 같으므로, 앨범 이름은 보내는 글에 함께 넣는다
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
            {note}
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
        <p className="out-note dim share-foot">{foot}</p>
      </div>
    </div>
  )
}
