import { useCallback, useEffect, useRef, useState } from 'react'
import { Dialog } from './Dialog'
import { lockUrl, makeToken, type LockKind } from './lock'
import { PinDialog } from './Pin'
import type { DriveSource } from './sources'
import type { AlbumSummary } from './types'
import { clipLabel, videoFolder, type Videos } from './video'

/**
 * 앨범 공유 (본인만).
 *  - 한 권 공유: 스위치를 켜면 그 앨범 폴더에만 '링크가 있는 사람 보기' 권한을 건다. 끄면 바로 지운다.
 *  - 공유 묶음: 여러 권을 링크 하나로. Drive 'Travel Library/공유 묶음' 에 받는 사람용 목록 파일(JSON)을 두고
 *    그 파일과 묶인 앨범 폴더에 권한을 건다. 묶음을 고쳐도 같은 링크.
 * 폴더에 건 권한이라 앨범을 고쳐 다시 올려도 같은 링크로 새 내용이 보인다.
 * 영상은 앨범 폴더 밖('영상/<앨범 id>')에 있다. 공유할 때 '앨범과 영상'을 고른 링크만 영상 폴더도 열고 그 위치를 링크(묶음은 목록 파일)에 담는다.
 * 폴더 권한은 '한 권 공유' 나 '켜진 묶음' 중 하나라도 쓰고 있으면 남기고, 아무도 안 쓸 때만 지운다.
 * 누가 쓰는지는 '공유 묶음/목록.json'(본인만 보는 파일)에 적어 둔다.
 * 링크마다 공유하는 사람이 정한 숫자 4자리 비밀번호가 있다(lock.ts). 다시 볼 수 있게 이 목록에 함께 적는다.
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
  /** 영상도 함께 공유할 때: 이 앨범의 영상 폴더 */
  film?: string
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
  /** 영상도 함께 공유할 때: 영상 폴더들 */
  films?: string[]
  on: boolean
}
/** 링크 하나의 비밀번호와, 그 비밀번호로 잠근 주소 */
export interface Lock {
  pin: string
  token: string
  /** 한 권 공유에 영상도 넣었을 때: 영상 폴더 */
  film?: string
}
interface Registry {
  schema: 1
  singles: string[]
  bundles: BundleRec[]
  /** 폴더ID(한 권) 또는 파일ID(묶음) → 비밀번호 */
  locks?: Record<string, Lock>
}

export interface Shares {
  /** 앨범 한 권 공유 상태 (undefined: 아직 모름) */
  isOn(a: AlbumSummary): boolean | undefined
  busy(a: AlbumSummary): boolean
  /** 이 앨범에 딸린 영상의 이름('영상·쇼츠'). 없으면 null */
  filmOf(a: AlbumSummary): string | null
  /** 켤 때는 비밀번호가 필요하다. film: 영상도 함께 */
  toggle(a: AlbumSummary, pin?: string, film?: boolean): Promise<boolean>
  lockOf(id: string | undefined): Lock | undefined
  /** 묶음의 비밀번호 바꾸기 */
  setPin(id: string, pin: string): Promise<void>
  /** 켜 둔 한 권 공유의 비밀번호와 영상 포함 바꾸기 */
  change(a: AlbumSummary, pin: string, film: boolean): Promise<void>
  /** 공유 묶음 (null: 아직 모름) */
  bundles: BundleRec[] | null
  bundleBusy: boolean
  folderOf(a: AlbumSummary): string | undefined
  /** 묶음 파일 ID 를 돌려준다 */
  saveBundle(id: string | null, name: string, albums: AlbumSummary[], pin: string, film: boolean): Promise<string>
  setBundleOn(id: string, on: boolean): Promise<void>
  deleteBundle(id: string): Promise<void>
  /** 지울 앨범을 모든 공유에서 뺀다: 한 권 공유, 묶음, 링크 권한 */
  dropAlbum(a: AlbumSummary): Promise<void>
  error: string | null
  clearError(): void
}

/** 비밀번호를 적은 목록. 비밀번호와 영상 포함이 그대로면 링크도 그대로 둔다 */
async function withLock(cur: Registry, kind: LockKind, id: string, pin: string, film = ''): Promise<Registry> {
  const old = cur.locks?.[id]
  if (old?.pin === pin && (old.film ?? '') === film) return cur
  const token = await makeToken(kind, film ? `${id}~${film}` : id, pin)
  return { ...cur, locks: { ...cur.locks, [id]: { pin, token, ...(film && { film }) } } }
}

/** 자동 묶음 이름: '2025년 앨범 3권' / '2023–2025년 앨범 4권' */
export function autoBundleName(albums: { year: number }[]) {
  const ys = [...new Set(albums.map((a) => a.year))].sort()
  const y = ys.length === 1 ? `${ys[0]}년` : `${ys[0]}–${ys[ys.length - 1]}년`
  return `${y} 앨범 ${albums.length}권`
}

/** 켜진 묶음이 쓰고 있는 앨범 폴더인지 */
const inBundle = (reg: Registry, fid: string) => reg.bundles.find((b) => b.on && b.folders.includes(fid))
/** 켜진 공유 중 하나라도 이 폴더(앨범이나 영상)를 쓰는지 */
const needed = (reg: Registry, id: string) =>
  reg.singles.some((f) => f === id || reg.locks?.[f]?.film === id) ||
  reg.bundles.some((b) => b.on && (b.folders.includes(id) || b.films?.includes(id)))
/** 한 권 공유가 켜졌는지. 적어 둔 목록이 아니라 실제 링크 권한을 따른다 (열려 있는 링크를 '꺼짐'으로 보이지 않게) */
const isOpen = (reg: Registry, perm: Set<string>, fid: string) =>
  perm.has(fid) && (reg.singles.includes(fid) || !inBundle(reg, fid))

export function useShares(drive: DriveSource | null, albums: AlbumSummary[] | undefined, videos: Videos): Shares | null {
  const [ids, setIds] = useState<Record<string, string>>({})
  const [perm, setPerm] = useState<Set<string> | null>(null) // 실제로 링크 권한이 걸린 폴더
  const [reg, setReg] = useState<Registry | null>(null)
  const regRef = useRef<{ fileId: string; data: Registry } | null>(null)
  const permRef = useRef<Set<string>>(new Set())
  const [busy, setBusy] = useState<Set<string>>(new Set())
  const [bundleBusy, setBundleBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!drive) {
      // 로그아웃: 이전 계정의 공유 상태를 잊는다
      regRef.current = null
      permRef.current = new Set()
      setIds({})
      setPerm(null)
      setReg(null)
      return
    }
    if (!albums) return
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

  /** 목록을 읽고 고치는 일은 하나씩 차례로: 빠르게 연달아 누르거나 다른 기기에서 바꿔도 서로 덮어쓰지 않게 */
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const inTurn = useCallback(
    <T,>(job: (cur: Registry) => Promise<T>): Promise<T> => {
      const p = queue.current.then(async () => {
        if (!drive || !regRef.current) throw new Error('공유 상태를 아직 모릅니다')
        return job(await drive.readJsonFile<Registry>(regRef.current.fileId))
      })
      queue.current = p.catch(() => {})
      return p
    },
    [drive],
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
    async (fids: (string | undefined)[], data: Registry) => {
      for (const f of new Set(fids)) if (f && !needed(data, f)) await ensure(f, false)
    },
    [ensure],
  )

  /** 영상도 함께일 때 그 앨범의 영상 폴더 (영상이 없으면 빈 글자) */
  const filmId = useCallback(
    async (a: AlbumSummary, film?: boolean) => (film && drive && videos[a.id]?.length ? drive.folderId(videoFolder(a.id)) : ''),
    [drive, videos],
  )

  const toggle = useCallback(
    async (a: AlbumSummary, pin?: string, withFilm?: boolean) => {
      const reg0 = regRef.current?.data
      if (!drive || !reg0) return false
      setBusy((b) => new Set(b).add(a.id))
      setError(null)
      let on = true
      try {
        const fid = await idOf(a)
        on = !isOpen(reg0, permRef.current, fid)
        const film = on ? await filmId(a, withFilm) : ''
        await inTurn(async (cur) => {
          const others = cur.singles.filter((f) => f !== fid)
          if (on) {
            if (!pin) throw new Error('비밀번호가 필요합니다')
            await commit({ ...(await withLock(cur, 's', fid, pin, film)), singles: [...others, fid] })
            try {
              await ensure(fid, true)
              if (film) await ensure(film, true)
            } catch (e) {
              const back = { ...cur, singles: others } // 켜지 못했으면 목록에도 권한에도 남기지 않는다
              await commit(back).catch(() => {})
              await release([fid, film], back).catch(() => {})
              throw e
            }
          } else {
            // 끌 때는 링크 권한부터 지운다: 지우지 못했으면 '공유 중'으로 남는다
            const data = { ...cur, singles: others }
            await release([fid, cur.locks?.[fid]?.film], data)
            await commit(data)
            const b = inBundle(data, fid)
            if (b) setError(`‘${b.name}’ 묶음에도 들어 있어 이 앨범은 계속 열립니다. 막으려면 그 묶음도 꺼 주세요.`)
          }
        })
        return on
      } catch (e) {
        setError(on ? '공유를 켜지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.' : '공유를 끄지 못했습니다. 링크가 아직 열릴 수 있으니 다시 눌러 주세요.')
        throw e
      } finally {
        setBusy((b) => {
          const n = new Set(b)
          n.delete(a.id)
          return n
        })
      }
    },
    [drive, idOf, filmId, inTurn, ensure, commit, release],
  )

  const setPin = useCallback(
    async (id: string, pin: string) => {
      setError(null)
      try {
        await inTurn(async (cur) => commit(await withLock(cur, 'b', id, pin)))
      } catch (e) {
        setError('비밀번호를 저장하지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.')
        throw e
      }
    },
    [inTurn, commit],
  )

  const change = useCallback(
    async (a: AlbumSummary, pin: string, withFilm: boolean) => {
      setError(null)
      try {
        const [fid, film] = [await idOf(a), await filmId(a, withFilm)]
        await inTurn(async (cur) => {
          const old = cur.locks?.[fid]?.film
          const data = { ...(await withLock(cur, 's', fid, pin, film)), singles: [...cur.singles.filter((f) => f !== fid), fid] }
          if (old !== film) await release([old], data) // 영상을 뺄 때는 권한부터 지운다
          await commit(data)
          if (film)
            await ensure(film, true).catch(async (e) => {
              await commit(cur).catch(() => {})
              throw e
            })
        })
      } catch (e) {
        setError('공유를 바꾸지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.')
        throw e
      }
    },
    [idOf, filmId, inTurn, commit, ensure, release],
  )

  const withBundle = useCallback(async <T,>(what: string, fn: () => Promise<T>): Promise<T> => {
    setBundleBusy(true)
    setError(null)
    try {
      return await fn()
    } catch (e) {
      setError(`묶음을 ${what} 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.`)
      throw e
    } finally {
      setBundleBusy(false)
    }
  }, [])

  const saveBundle = useCallback(
    (id: string | null, name: string, list: AlbumSummary[], pin: string, withFilm: boolean) =>
      withBundle(id ? '저장하지' : '만들지', () => inTurn(async (cur) => {
        if (!drive) throw new Error('로그인이 필요합니다')
        const items: BundleAlbum[] = []
        for (const a of [...list].sort((x, y) => x.start.localeCompare(y.start))) {
          const folderId = await idOf(a)
          const film = await filmId(a, withFilm)
          items.push({
            folderId,
            title: a.title,
            year: a.year,
            start: a.start,
            end: a.end,
            regions: a.regions.slice(0, 4),
            cover: a.cover.startsWith(`${a.folder}/`) ? a.cover.slice(a.folder.length + 1) : 'cover.webp',
            page_count: a.page_count,
            ...(film && { film }),
          })
        }
        const doc: BundleDoc = { schema: 1, name, albums: items, updated_at: new Date().toISOString() }
        const folders = items.map((i) => i.folderId)
        const films = items.flatMap((i) => i.film ?? [])
        const old = id ? cur.bundles.find((b) => b.id === id) : undefined
        const on = old ? old.on : true
        let fileId = id ?? ''
        let data = cur
        try {
          // 파일 이름 앞에 '묶음 -': 이름을 '즐겨찾기'나 '목록'으로 지어도 내부 파일과 겹치지 않게
          if (!id) fileId = await drive.createJsonFile(await drive.sharesFolder(), `묶음 - ${name}.json`, doc)
          if (on) for (const f of [...folders, ...films]) await ensure(f, true)
          if (id) await drive.updateJsonFile(id, doc)
          const rec: BundleRec = { id: fileId, name, folders, films, on }
          data = { ...(await withLock(cur, 'b', fileId, pin)), bundles: old ? cur.bundles.map((b) => (b.id === id ? rec : b)) : [...cur.bundles, rec] }
          await commit(data)
          if (!id) await drive.setShared(fileId, true)
        } catch (e) {
          // 만들다 만 묶음과 그 때문에 연 권한을 남기지 않는다
          if (!id) {
            if (fileId) await drive.deleteFile(fileId).catch(() => {})
            await commit(cur).catch(() => {})
          }
          await release([...folders, ...films], cur).catch(() => {})
          throw e
        }
        if (old) await release([...old.folders, ...(old.films ?? [])], data)
        return fileId
      })),
    [drive, idOf, filmId, inTurn, ensure, commit, release, withBundle],
  )

  const setBundleOn = useCallback(
    (id: string, on: boolean) =>
      withBundle(on ? '켜지' : '끄지', () => inTurn(async (cur) => {
        const b = cur.bundles.find((x) => x.id === id)
        if (!drive || !b) return
        const data: Registry = { ...cur, bundles: cur.bundles.map((x) => (x.id === id ? { ...x, on } : x)) }
        if (on) {
          try {
            await commit(data)
            for (const f of [...b.folders, ...(b.films ?? [])]) await ensure(f, true)
            await drive.setShared(id, true)
          } catch (e) {
            await commit(cur).catch(() => {})
            await release([...b.folders, ...(b.films ?? [])], cur).catch(() => {})
            throw e
          }
        } else {
          // 끌 때는 링크 권한부터 지운다
          await drive.setShared(id, false)
          await release([...b.folders, ...(b.films ?? [])], data)
          await commit(data)
        }
      })),
    [drive, inTurn, ensure, commit, release, withBundle],
  )

  const deleteBundle = useCallback(
    (id: string) =>
      withBundle('지우지', () => inTurn(async (cur) => {
        const b = cur.bundles.find((x) => x.id === id)
        if (!drive || !b) return
        await drive.deleteFile(id).catch((e) => {
          if (!String((e as Error).message).includes('404')) throw e
        })
        const locks = { ...cur.locks }
        delete locks[id]
        const data: Registry = { ...cur, locks, bundles: cur.bundles.filter((x) => x.id !== id) }
        await release([...b.folders, ...(b.films ?? [])], data)
        await commit(data)
      })),
    [drive, inTurn, commit, release, withBundle],
  )

  const dropAlbum = useCallback(
    async (a: AlbumSummary) => {
      const fid = await idOf(a)
      await inTurn(async (cur) => {
        if (!drive) return
        const bundles: BundleRec[] = []
        const gone = [fid, cur.locks?.[fid]?.film]
        for (const b of cur.bundles) {
          if (!b.folders.includes(fid)) {
            bundles.push(b)
            continue
          }
          const doc = await drive.readJsonFile<BundleDoc>(b.id)
          const left = doc.albums.filter((x) => x.folderId !== fid)
          const film = doc.albums.find((x) => x.folderId === fid)?.film
          gone.push(film)
          // '2025년 앨범 3권' 같은 자동 이름이면 권수도 맞춘다
          const name = left.length && doc.name === autoBundleName(doc.albums) ? autoBundleName(left) : b.name
          if (left.length) {
            await drive.updateJsonFile(b.id, { ...doc, name, albums: left, updated_at: new Date().toISOString() })
            bundles.push({ ...b, name, folders: b.folders.filter((f) => f !== fid), films: b.films?.filter((f) => f !== film) })
          } else await drive.setShared(b.id, false).then(() => drive.deleteFile(b.id)) // 이 앨범뿐이던 묶음
        }
        const data = { ...cur, singles: cur.singles.filter((f) => f !== fid), bundles }
        await release(gone, data)
        if (data.singles.length !== cur.singles.length || cur.bundles.some((b) => b.folders.includes(fid))) await commit(data)
      })
    },
    [drive, idOf, inTurn, release, commit],
  )
  const clearError = useCallback(() => setError(null), [])

  if (!drive) return null
  return {
    isOn: (a) => (reg && perm && ids[a.id] ? isOpen(reg, perm, ids[a.id]) : undefined),
    busy: (a) => busy.has(a.id),
    toggle,
    lockOf: (id) => (id ? reg?.locks?.[id] : undefined),
    filmOf: (a) => clipLabel(videos[a.id]),
    setPin,
    change,
    bundles: reg ? reg.bundles : null,
    bundleBusy,
    folderOf: (a) => ids[a.id],
    saveBundle,
    setBundleOn,
    deleteBundle,
    dropAlbum,
    error,
    clearError,
  }
}

/** 공유 스위치. 켜면 비밀번호를 정하고, 정하면 링크 창 */
export function ShareSwitch({
  shares,
  album,
  compact,
  shelf,
}: {
  shares: Shares
  album: AlbumSummary
  compact?: boolean
  /** 서재 선반: 글자가 앞, 스위치가 뒤. '공유 중'을 누르면 링크 창 */
  shelf?: boolean
}) {
  const [dlg, setDlg] = useState<'pin' | 'link' | null>(null)
  const fid = shares.folderOf(album)
  const lock = shares.lockOf(fid)
  const state = shares.isOn(album)
  const busy = shares.busy(album)
  const film = shares.filmOf(album)

  const flip = () => {
    if (state) shares.toggle(album).catch(() => {}) // 오류 문장은 shares.error 로 보인다
    else setDlg('pin')
  }
  const submit = async (pin: string, withFilm: boolean) => {
    if (state) await shares.change(album, pin, withFilm)
    else await shares.toggle(album, pin, withFilm)
    setDlg('link')
  }
  // 비밀번호가 없던 때 켠 공유는 먼저 비밀번호를 정한다
  const openLink = () => setDlg(lock ? 'link' : 'pin')

  return (
    <div className={`share-row${compact ? ' compact' : ''}`} onClick={(e) => e.stopPropagation()}>
      {shelf &&
        (state && !busy ? (
          <button className="share-text" onClick={openLink} title="공유 링크 다시 보기">
            공유 중
          </button>
        ) : (
          <span className="share-text">{busy ? '바꾸는 중…' : '공유'}</span>
        ))}
      <button
        className={`switch${state ? ' on' : ''}`}
        role="switch"
        aria-checked={!!state}
        disabled={busy || state === undefined}
        onClick={flip}
        aria-label={`${album.title} 링크 공유`}
        title={state ? '공유 끄기 (링크가 바로 막힙니다)' : '이 앨범만 링크로 공유'}
      >
        <span className="knob" />
      </button>
      {!shelf && <span className="share-text">{busy ? '바꾸는 중…' : state ? '공유 중' : '공유'}</span>}
      {!shelf && state && !busy && (
        <button className="link-btn" onClick={openLink}>
          링크
        </button>
      )}
      {dlg === 'pin' && (
        <PinDialog
          initial={lock?.pin}
          change={state}
          action={state ? '저장' : '공유하기'}
          film={film}
          withFilm={!!lock?.film}
          onSubmit={submit}
          onClose={() => setDlg(null)}
        />
      )}
      {dlg === 'link' && lock && (
        <ShareDialog
          lock={lock}
          film={film && (lock.film ? `앨범과 ${film}` : '앨범만')}
          onPin={() => setDlg('pin')}
          message={`${album.start.slice(0, 4)} ${album.title} 앨범 함께 보기`}
          note={`‘${album.title}’ 한 권만 볼 수 있는 링크입니다. 받은 사람은 로그인 없이 넘겨 보고, ${lock.film ? `${film ?? '영상'} 보기와 ` : ''}PDF 저장·인쇄도 할 수 있습니다.`}
          foot="스위치를 끄면 이 링크는 바로 막힙니다. 같은 비밀번호로 다시 켜면 같은 링크가 열립니다."
          onClose={() => setDlg(null)}
        />
      )}
    </div>
  )
}

/** 공유하다 생긴 문제: 서재에서도 앨범을 보는 중에도 화면 위에 보인다 */
export function ShareAlert({ shares }: { shares: Shares | null | undefined }) {
  if (!shares?.error) return null
  return (
    <div className="alert" role="alert">
      <p>{shares.error}</p>
      <button onClick={shares.clearError}>확인</button>
    </div>
  )
}

export function ShareDialog({
  message,
  lock,
  film,
  onPin,
  note,
  foot,
  onClose,
}: {
  message: string
  lock: Lock
  /** 함께 보내는 것 (영상이 딸린 앨범일 때만) */
  film?: string | null
  /** 비밀번호(와 영상 포함) 바꾸기 */
  onPin?: () => void
  note: string
  foot: string
  onClose: () => void
}) {
  const url = lockUrl(lock.token)
  const [copied, setCopied] = useState<boolean | null>(null) // null: 아직 누르지 않음
  // 카톡 미리보기 카드는 모든 앨범이 같으므로, 앨범 이름은 보내는 글에 함께 넣는다
  const canShare = typeof navigator.share === 'function'

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${message}\n${url}`)
      setCopied(true)
    } catch {
      const t = document.createElement('textarea')
      t.value = `${message}\n${url}`
      document.body.appendChild(t)
      t.select()
      setCopied(document.execCommand('copy'))
      t.remove()
    }
  }

  return (
    <Dialog
      title="공유 링크"
      onClose={onClose}
      foot={foot}
      actions={
        <>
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
        </>
      }
    >
      <p className="out-note dim" style={{ marginTop: 0 }}>
        {note}
      </p>
      <div className="share-msg">
        <strong>{message}</strong>
        <span>{url}</span>
      </div>
      {film && (
        <div className="share-pin what">
          <span>보내는 것</span>
          <strong>{film}</strong>
          {onPin && (
            <button className="link-btn" onClick={onPin}>
              바꾸기
            </button>
          )}
        </div>
      )}
      <div className="share-pin">
        <span>비밀번호</span>
        <strong>{lock.pin}</strong>
        {onPin && (
          <button className="link-btn" onClick={onPin}>
            바꾸기
          </button>
        )}
      </div>
      <p className="out-note dim">보내는 글에는 비밀번호가 들어가지 않습니다. 받는 분에게 따로 알려 주세요.</p>
      {copied === false && <p className="out-error">복사하지 못했어요. 위의 링크를 길게 눌러 직접 복사해 주세요.</p>}
    </Dialog>
  )
}
