import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { DriveFiles } from './sources'
import type { AlbumSummary, LibraryIndex } from './types'

/**
 * 앨범 지우기 (본인만). 서재는 Drive '공유 묶음/삭제 요청.json' 에 지울 앨범을 적기만 하고 바로 숨긴다.
 * 하루(UNDO_HOURS, 엔진의 library.delete_wait_hours 와 같게)가 지나면 PC 의 엔진이 Drive 앨범을 휴지통으로 보낸다. OneDrive 원본 사진은 그대로 둔다.
 */
const FILE = '삭제 요청.json'
const KEY = 'memorium.removals'
const UNDO_HOURS = 24

export interface Removal {
  id: string
  title: string
  folder: string
  at: string
  /** 엔진이 정리를 시작함: 되돌릴 수 없다 */
  started?: boolean
}
interface Doc {
  schema: 1
  albums: Removal[]
}
export interface Removals {
  list: Removal[]
  ids: Set<string>
  add(a: AlbumSummary): Promise<void>
  undo(id: string): Promise<void>
  busy: boolean
  error: string | null
}

/** 되돌릴 수 있는 마지막 때 */
export const undoUntil = (r: Removal) => new Date(Date.parse(r.at) + UNDO_HOURS * 3600_000)

function cached(): Removal[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]')
    return Array.isArray(v) ? v.filter((x) => typeof x?.id === 'string') : []
  } catch {
    return []
  }
}

/** 로그아웃: 이 기기에 남은 기록을 지운다 */
export function forgetRemovals() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* 무시 */
  }
}

export function useRemovals(drive: DriveFiles | null, index: LibraryIndex | null): Removals | null {
  const [list, setList] = useState<Removal[]>(cached) // 서재가 열릴 때 지운 앨범이 잠깐 보이지 않게 먼저 쓴다
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const queue = useRef<Promise<unknown>>(Promise.resolve()) // 읽고 쓰는 일은 차례로

  const put = useCallback((v: Removal[]) => {
    setList(v)
    try {
      localStorage.setItem(KEY, JSON.stringify(v))
    } catch {
      /* 무시 */
    }
  }, [])

  // 서재 목록을 새로 받을 때마다 함께 새로 읽는다
  useEffect(() => {
    if (!drive || !index) return
    let live = true
    queue.current = queue.current.then(async () => {
      try {
        const id = await drive.findFile(await drive.sharesFolder(), FILE)
        const doc = id ? await drive.readJsonFile<Doc>(id) : null
        if (live) put(doc?.albums ?? [])
      } catch (e) {
        console.warn(e) // 읽지 못하면 이 기기에 남은 것을 그대로 쓴다
      }
    })
    return () => {
      live = false
    }
  }, [drive, index, put])

  const change = useCallback(
    (fail: string, fn: (cur: Removal[]) => Removal[]): Promise<void> => {
      setBusy(true)
      setError(null)
      const p = queue.current.then(async () => {
        try {
          if (!drive) throw new Error('로그인이 필요합니다')
          const dir = await drive.sharesFolder()
          const id = await drive.findFile(dir, FILE)
          const next = fn(id ? (await drive.readJsonFile<Doc>(id)).albums : [])
          const doc: Doc = { schema: 1, albums: next }
          if (id) await drive.updateJsonFile(id, doc)
          else await drive.createJsonFile(dir, FILE, doc)
          put(next)
        } catch (e) {
          setError(e instanceof TooLate ? e.message : fail)
          throw e
        } finally {
          setBusy(false)
        }
      })
      queue.current = p.catch(() => {})
      return p
    },
    [drive, put],
  )

  const add = useCallback(
    (a: AlbumSummary) =>
      change('앨범을 지우지 못했습니다. 앨범은 그대로 있습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.', (cur) => [
        ...cur.filter((r) => r.id !== a.id),
        { id: a.id, title: a.title, folder: a.folder, at: new Date().toISOString() },
      ]),
    [change],
  )
  const undo = useCallback(
    (id: string) =>
      change('되돌리지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.', (cur) => {
        const r = cur.find((x) => x.id === id)
        if (!r || r.started) throw new TooLate('이미 정리가 시작되어 되돌릴 수 없습니다. 원본 사진은 OneDrive에 그대로 있습니다.')
        return cur.filter((x) => x.id !== id)
      }),
    [change],
  )

  const ids = useMemo(() => new Set(list.map((r) => r.id)), [list])
  return drive ? { list, ids, add, undo, busy, error } : null
}

class TooLate extends Error {}
