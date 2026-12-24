/** 개발용(로컬 미리보기 ?local&fakeshare): 공유 기능을 메모리 안에서 흉내 낸다. 배포판에는 들어가지 않는다. */
import type { DriveSource } from './sources'

let one: DriveSource | null = null

export function makeFakeDrive(): DriveSource {
  if (one) return one
  const files = new Map<string, { parent: string; name: string; data: unknown }>()
  const perm = new Set<string>()
  let n = 0
  const fake = {
    signedIn: true,
    async sharedFolders() {
      return new Set([...perm].filter((id) => id.startsWith('fold:')))
    },
    async folderId(folder: string) {
      return `fold:${folder}`
    },
    async sharesFolder() {
      return 'shares'
    },
    async findFile(parent: string, name: string) {
      return [...files.entries()].find(([, f]) => f.parent === parent && f.name === name)?.[0] ?? null
    },
    async readJsonFile(id: string) {
      return structuredClone(files.get(id)!.data)
    },
    async createJsonFile(parent: string, name: string, data: unknown) {
      const id = `file${++n}`
      files.set(id, { parent, name, data: structuredClone(data) })
      return id
    },
    async updateJsonFile(id: string, data: unknown) {
      files.get(id)!.data = structuredClone(data)
    },
    async deleteFile(id: string) {
      files.delete(id)
      perm.delete(id)
    },
    async setShared(id: string, on: boolean) {
      if (on) perm.add(id)
      else perm.delete(id)
    },
  }
  // __fake.fail = 'setShared' 처럼 적으면 그 일이 실패한다 (인터넷이 끊긴 경우 시험)
  const box = { files, perm, fail: '' }
  ;(window as unknown as { __fake: unknown }).__fake = box
  one = new Proxy(fake, {
    get: (t, k) => {
      if (k === box.fail) return () => Promise.reject(new Error('Drive 오류 500'))
      return t[k as keyof typeof t]
    },
  }) as unknown as DriveSource
  return one
}
