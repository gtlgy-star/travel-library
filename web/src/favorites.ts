import { useCallback, useEffect, useRef, useState } from 'react'
import type { DriveFiles } from './sources'

/**
 * 즐겨찾기 (본인만). Drive '공유 묶음/즐겨찾기.json' 에 앨범 id 만 적어 휴대폰·PC 에서 같게 보인다.
 * 공유하지 않는 파일이라 받는 사람은 볼 수 없다. Drive 가 없으면(로컬 미리보기) 이 기기에만 기억한다.
 */
const FILE = '즐겨찾기.json'
const KEY = 'memorium.favorites'
interface Doc {
  schema: 1
  albums: string[]
}

function cached(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]')
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []
  } catch {
    return []
  }
}
function remember(ids: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(ids))
  } catch {
    /* 무시 */
  }
}

/** 로그아웃: 이 기기에 남은 즐겨찾기를 지운다 */
export function forgetFavorites() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* 무시 */
  }
}

export interface Favorites {
  has(id: string): boolean
  toggle(id: string): void
  error: string | null
}

export function useFavorites(drive: DriveFiles | null): Favorites {
  const [ids, setIds] = useState<string[]>(cached) // 먼저 이 기기에 남은 것을 보이고 Drive 것으로 바꾼다
  const [error, setError] = useState<string | null>(null)
  const idsRef = useRef(ids)
  const queue = useRef<Promise<unknown>>(Promise.resolve()) // 읽고 쓰는 일은 차례로
  const pending = useRef(0)

  const put = useCallback((list: string[]) => {
    idsRef.current = list
    setIds(list)
    remember(list)
  }, [])

  useEffect(() => {
    if (!drive) return
    let live = true
    queue.current = queue.current.then(async () => {
      try {
        const id = await drive.findFile(await drive.sharesFolder(), FILE)
        const doc = id ? await drive.readJsonFile<Doc>(id) : null
        if (live && !pending.current) put(doc?.albums ?? [])
      } catch (e) {
        if (live) setError(`즐겨찾기를 읽지 못했습니다: ${(e as Error).message}`)
      }
    })
    return () => {
      live = false
    }
  }, [drive, put])

  const toggle = useCallback(
    (album: string) => {
      const on = !idsRef.current.includes(album)
      const apply = (l: string[], v: boolean) => (v ? [...l.filter((x) => x !== album), album] : l.filter((x) => x !== album))
      put(apply(idsRef.current, on))
      setError(null)
      if (!drive) return
      pending.current++
      queue.current = queue.current.then(async () => {
        try {
          // 다른 기기에서 바꾼 것을 덮어쓰지 않도록 최신 목록에 이번 것만 더하거나 뺀다
          const dir = await drive.sharesFolder()
          const id = await drive.findFile(dir, FILE)
          const cur = id ? ((await drive.readJsonFile<Doc>(id)).albums ?? []) : []
          const doc: Doc = { schema: 1, albums: apply(cur, on) }
          if (id) await drive.updateJsonFile(id, doc)
          else await drive.createJsonFile(dir, FILE, doc)
          if (pending.current === 1) put(doc.albums)
        } catch (e) {
          put(apply(idsRef.current, !on)) // 저장하지 못했으면 되돌린다
          setError(`즐겨찾기를 저장하지 못했습니다: ${(e as Error).message}`)
        } finally {
          pending.current--
        }
      })
    },
    [drive, put],
  )

  return { has: (id) => ids.includes(id), toggle, error }
}
