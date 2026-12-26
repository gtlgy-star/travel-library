import { videoWorker } from './video'

/**
 * 앨범 데이터 읽기.
 *  - DriveSource : Google Drive 의 'Travel Library' 폴더 (로그인한 본인만 접근). 배포용.
 *  - PublicSource: 공유 링크로 연 앨범 폴더 하나 (로그인 없이, 공유가 켜진 동안만).
 *  - LocalSource : 같은 서버의 /library 경로 (개발용, `npm run dev` 가 data/library 를 보여 줌).
 * 이미지는 blob URL 로 만들어 메모리에 두고, Drive 이미지는 Cache Storage 에도 저장해 다음 방문 때 다시 받지 않는다.
 */

export interface Source {
  kind: 'drive' | 'local'
  json<T>(path: string): Promise<T>
  image(path: string): Promise<string>
  download(path: string): Promise<string>
  /** 파일 내용 (PDF 쪽 자르기용) */
  bytes(path: string): Promise<ArrayBuffer>
  /** 바로 재생할 수 있는 영상 주소. 이 브라우저에서 안 되면 null (wholeVideo 로 전체를 받는다) */
  video(path: string, size: number): Promise<string | null>
  wholeVideo(path: string, size: number, got: (bytes: number) => void, stop: AbortSignal): Promise<string>
}

const memo = new Map<string, Promise<string>>()
const IMAGE_CACHE = 'tpb-images-v1'

export class LocalSource implements Source {
  kind = 'local' as const
  private base: string
  constructor(base: string) {
    this.base = base.replace(/\/$/, '')
  }
  private url(path: string) {
    return `${this.base}/${path.split('/').map(encodeURIComponent).join('/')}`
  }
  async json<T>(path: string): Promise<T> {
    const r = await fetch(this.url(path), { cache: 'no-cache' })
    if (!r.ok) throw new Error(`${path}: ${r.status}`)
    return r.json()
  }
  image(path: string) {
    const key = `local:${this.base}/${path}`
    if (!memo.has(key)) {
      memo.set(
        key,
        new Promise((resolve, reject) => {
          const url = this.url(path)
          const img = new Image()
          img.onload = () => resolve(url)
          img.onerror = () => reject(new Error(path))
          img.src = url
        }),
      )
    }
    return memo.get(key)!
  }
  async download(path: string) {
    return this.url(path)
  }
  async bytes(path: string) {
    const r = await fetch(this.url(path))
    if (!r.ok) throw new Error(`${path}: ${r.status}`)
    return r.arrayBuffer()
  }
  async video(path: string) {
    return this.url(path)
  }
  async wholeVideo(path: string) {
    return this.url(path)
  }
}

// ---------------------------------------------------------------- Google Drive

interface DriveFile {
  id: string
  name: string
  mimeType: string
  md5Checksum?: string
  modifiedTime?: string
}

declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient(cfg: {
            client_id: string
            scope: string
            prompt?: string
            callback: (r: { access_token?: string; expires_in?: number; error?: string }) => void
            error_callback?: (e: { type: string; message?: string }) => void
          }): { requestAccessToken(o?: { prompt?: string }): void }
          revoke(token: string, cb?: () => void): void
        }
      }
    }
  }
}

const API = 'https://www.googleapis.com/drive/v3'
const FOLDER = 'application/vnd.google-apps.folder'
const TOKEN_KEY = 'tpb.drive.token'

function loadGis(): Promise<void> {
  if (window.google?.accounts) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = 'https://accounts.google.com/gsi/client'
    s.async = true
    s.onload = () => resolve()
    s.onerror = () => reject(new Error('Google 로그인 스크립트를 불러오지 못했습니다'))
    document.head.appendChild(s)
  })
}

/**
 * Drive 폴더 하나를 뿌리로 삼아 경로("pages/p001.webp")로 파일을 찾는 공통 부분.
 * 요청 방법(로그인 토큰 / 공개 API 키)과 뿌리 폴더만 하위 클래스가 정한다.
 */
abstract class DriveBase implements Source {
  kind = 'drive' as const
  private folders = new Map<string, Promise<Map<string, DriveFile>>>()
  protected abstract api(url: string, init?: RequestInit): Promise<Response>
  protected abstract root(): Promise<string>
  protected abstract memoKey: string

  private list(folderId: string): Promise<Map<string, DriveFile>> {
    if (!this.folders.has(folderId)) {
      const p = (async () => {
        const out = new Map<string, DriveFile>()
        let pageToken = ''
        do {
          const q = encodeURIComponent(`'${folderId}' in parents and trashed=false`)
          const fields = encodeURIComponent('nextPageToken,files(id,name,mimeType,md5Checksum,modifiedTime)')
          const r = await this.api(`${API}/files?q=${q}&fields=${fields}&pageSize=1000&pageToken=${pageToken}`)
          const data = await r.json()
          for (const f of data.files as DriveFile[]) out.set(f.name, f)
          pageToken = data.nextPageToken || ''
        } while (pageToken)
        return out
      })()
      p.catch(() => this.folders.delete(folderId))
      this.folders.set(folderId, p)
    }
    return this.folders.get(folderId)!
  }

  protected clearListings() {
    this.folders.clear()
  }

  protected async resolve(path: string): Promise<DriveFile> {
    let folder = await this.root()
    const parts = path.split('/').filter((x) => x && x !== '.')
    for (let i = 0; i < parts.length; i++) {
      const f = (await this.list(folder)).get(parts[i])
      if (!f) throw new Error(`없는 파일: ${path}`)
      if (i === parts.length - 1) return f
      folder = f.id
    }
    throw new Error(path)
  }

  async json<T>(path: string): Promise<T> {
    const f = await this.resolve(path)
    const r = await this.api(`${API}/files/${f.id}?alt=media`)
    return r.json()
  }

  private async blob(path: string): Promise<Blob> {
    const f = await this.resolve(path)
    const key = `https://drive-cache.local/${f.id}/${f.md5Checksum || f.modifiedTime || ''}`
    const cache = 'caches' in window ? await caches.open(IMAGE_CACHE) : null
    const hit = cache && (await cache.match(key))
    if (hit) return hit.blob()
    const r = await this.api(`${API}/files/${f.id}?alt=media`)
    const b = await r.blob()
    cache?.put(key, new Response(b, { headers: { 'Content-Type': b.type } })).catch(() => {})
    return b
  }

  image(path: string) {
    const key = `${this.memoKey}:${path}`
    if (!memo.has(key)) {
      const p = this.blob(path).then((b) => URL.createObjectURL(b))
      p.catch(() => memo.delete(key))
      memo.set(key, p)
    }
    return memo.get(key)!
  }

  async download(path: string) {
    return URL.createObjectURL(await this.blob(path))
  }

  async bytes(path: string) {
    return (await this.blob(path)).arrayBuffer()
  }

  async video(_path: string, _size: number): Promise<string | null> {
    return null
  }

  /** 영상 전체를 받는다 (크므로 저장해 두지는 않는다) */
  async wholeVideo(path: string, _size: number, got: (bytes: number) => void, stop: AbortSignal) {
    const f = await this.resolve(path)
    const r = await this.api(`${API}/files/${f.id}?alt=media`, { signal: stop })
    const parts: Uint8Array<ArrayBuffer>[] = []
    let n = 0
    const read = r.body!.getReader()
    for (;;) {
      const { done, value } = await read.read()
      if (done) break
      parts.push(value)
      got((n += value.length))
    }
    return URL.createObjectURL(new Blob(parts, { type: 'video/mp4' }))
  }
}

/** 본인 서재: 로그인한 Google 계정의 'Travel Library' 폴더. 앨범 공유를 켜고 끌 수도 있다. */
export class DriveSource extends DriveBase implements DriveFiles {
  protected memoKey = 'drive'
  private token: string | null = null
  private expires = 0
  private client: { requestAccessToken(o?: { prompt?: string }): void } | null = null
  private pending: { resolve: (t: string) => void; reject: (e: Error) => void } | null = null
  private rootId: Promise<string> | null = null
  private clientId: string
  private scope: string
  private rootName: string

  constructor(clientId: string, scope: string, rootName: string) {
    super()
    this.clientId = clientId
    this.scope = scope
    this.rootName = rootName
    try {
      const saved = JSON.parse(sessionStorage.getItem(TOKEN_KEY) || 'null')
      if (saved && saved.expires > Date.now() + 60_000) {
        this.token = saved.token
        this.expires = saved.expires
      }
    } catch {
      /* 무시 */
    }
  }

  get signedIn() {
    return !!this.token && this.expires > Date.now() + 60_000
  }

  /** 버튼 클릭(사용자 동작) 안에서 불러야 팝업이 막히지 않는다. */
  async signIn(interactive = true): Promise<string> {
    await loadGis()
    if (!this.client) {
      this.client = window.google!.accounts.oauth2.initTokenClient({
        client_id: this.clientId,
        scope: this.scope,
        callback: (r) => {
          const p = this.pending
          this.pending = null
          if (r.error || !r.access_token) return p?.reject(new Error(r.error || '로그인 실패'))
          this.token = r.access_token
          this.expires = Date.now() + (r.expires_in ?? 3600) * 1000
          sessionStorage.setItem(TOKEN_KEY, JSON.stringify({ token: this.token, expires: this.expires }))
          p?.resolve(this.token)
        },
        error_callback: (e) => {
          const p = this.pending
          this.pending = null
          p?.reject(new Error(e.message || e.type))
        },
      })
    }
    return new Promise((resolve, reject) => {
      this.pending = { resolve, reject }
      this.client!.requestAccessToken({ prompt: interactive ? '' : 'none' })
    })
  }

  signOut() {
    if (this.token) window.google?.accounts.oauth2.revoke(this.token)
    this.token = null
    this.expires = 0
    this.client = null
    sessionStorage.removeItem(TOKEN_KEY)
    // 다른 계정으로 들어왔을 때 이전 계정의 폴더·사진이 보이지 않게 모두 잊는다
    this.rootId = null
    this.sharesId = null
    this.clearListings()
    for (const [key, url] of memo) {
      if (!key.startsWith(`${this.memoKey}:`)) continue
      memo.delete(key)
      url.then(URL.revokeObjectURL).catch(() => {})
    }
    if ('caches' in window) caches.delete(IMAGE_CACHE).catch(() => {})
  }

  protected async api(url: string, init: RequestInit = {}): Promise<Response> {
    if (!this.signedIn) await this.signIn(false)
    const go = () => fetch(url, { ...init, headers: { ...(init.headers || {}), Authorization: `Bearer ${this.token}` } })
    let r = await go()
    if (r.status === 401) {
      await this.signIn(false)
      r = await go()
    }
    if (!r.ok) throw new Error(`Drive 오류 ${r.status}`)
    return r
  }

  /** 필요한 구간만 받아 바로 재생: 서비스 워커(public/sw.js)가 로그인 토큰을 붙인다 */
  async video(path: string, size: number) {
    const f = await this.resolve(path)
    const ok = await videoWorker(async () => {
      if (!this.signedIn) await this.signIn(false)
      return this.token!
    })
    return ok ? `${import.meta.env.BASE_URL}video/${f.id}?size=${size}` : null
  }

  protected root(): Promise<string> {
    if (!this.rootId) {
      const p = (async () => {
        const q = encodeURIComponent(`name='${this.rootName.replace(/'/g, "\\'")}' and mimeType='${FOLDER}' and trashed=false`)
        const r = await this.api(`${API}/files?q=${q}&fields=files(id,name)&spaces=drive`)
        const files = (await r.json()).files as DriveFile[]
        if (!files.length) throw new Error(`Drive 에 '${this.rootName}' 폴더가 없습니다`)
        return files[0].id
      })()
      p.catch(() => (this.rootId = null))
      this.rootId = p
    }
    return this.rootId
  }

  /** 서재 목록·앨범 정보는 매번 새로 (새 앨범 자동 반영) */
  async json<T>(path: string): Promise<T> {
    if (path === 'albums.json') this.clearListings()
    return super.json<T>(path)
  }

  // ------------------------------------------------ 앨범 공유 (링크가 있는 사람 보기)

  /** 앨범 폴더의 Drive ID (공유 링크에 들어감) */
  async folderId(folder: string): Promise<string> {
    return (await this.resolve(folder)).id
  }

  /** 지금 링크 공유가 켜진 폴더 ID 목록 */
  async sharedFolders(): Promise<Set<string>> {
    const q = encodeURIComponent(`mimeType='${FOLDER}' and visibility='anyoneWithLink' and trashed=false`)
    const r = await this.api(`${API}/files?q=${q}&fields=files(id)&pageSize=1000&spaces=drive`)
    return new Set(((await r.json()).files as DriveFile[]).map((f) => f.id))
  }

  // ------------------------------------------------ 공유 묶음 파일 (Travel Library/공유 묶음)

  private sharesId: Promise<string> | null = null

  /** '공유 묶음' 폴더 (없으면 만든다). 엔진은 서재 폴더 바로 아래의 다른 폴더를 건드리지 않는다. */
  sharesFolder(): Promise<string> {
    if (!this.sharesId) {
      const p = (async () => {
        const root = await this.root()
        const found = await this.findFile(root, SHARES_DIR)
        if (found) return found
        const r = await this.api(`${API}/files?fields=id`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: SHARES_DIR, mimeType: FOLDER, parents: [root] }),
        })
        return (await r.json()).id as string
      })()
      p.catch(() => (this.sharesId = null))
      this.sharesId = p
    }
    return this.sharesId
  }

  async findFile(parent: string, name: string): Promise<string | null> {
    const q = encodeURIComponent(`'${parent}' in parents and name='${name.replace(/'/g, "\\'")}' and trashed=false`)
    const r = await this.api(`${API}/files?q=${q}&fields=files(id)&spaces=drive`)
    return ((await r.json()).files as DriveFile[])[0]?.id ?? null
  }

  async readJsonFile<T>(id: string): Promise<T> {
    return (await this.api(`${API}/files/${id}?alt=media`, { cache: 'no-cache' })).json()
  }

  async createJsonFile(parent: string, name: string, data: unknown): Promise<string> {
    const b = 'tpb' + Math.random().toString(36).slice(2)
    const body =
      `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
      JSON.stringify({ name, parents: [parent], mimeType: 'application/json' }) +
      `\r\n--${b}\r\nContent-Type: application/json\r\n\r\n` +
      JSON.stringify(data) +
      `\r\n--${b}--`
    const r = await this.api(`${UPLOAD}/files?uploadType=multipart&fields=id`, {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${b}` },
      body,
    })
    return (await r.json()).id as string
  }

  async updateJsonFile(id: string, data: unknown): Promise<void> {
    await this.api(`${UPLOAD}/files/${id}?uploadType=media&fields=id`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    })
  }

  async deleteFile(id: string): Promise<void> {
    await this.api(`${API}/files/${id}`, { method: 'DELETE' })
  }

  /** 공유 켜기/끄기. 폴더에 건 권한은 안의 파일(나중에 고친 쪽 포함)에 그대로 이어진다. */
  async setShared(folderId: string, on: boolean): Promise<void> {
    if (on) {
      await this.api(`${API}/files/${folderId}/permissions?fields=id`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'anyone', role: 'reader', allowFileDiscovery: false }),
      })
    } else {
      try {
        await this.api(`${API}/files/${folderId}/permissions/anyoneWithLink`, { method: 'DELETE' })
      } catch (e) {
        if (!String((e as Error).message).includes('404')) throw e // 이미 꺼져 있음
      }
    }
  }
}

// ------------------------------------------------ 공유 묶음 (여러 앨범을 링크 하나로)

export const SHARES_DIR = '공유 묶음'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3'

export interface DriveFiles {
  sharesFolder(): Promise<string>
  findFile(parent: string, name: string): Promise<string | null>
  readJsonFile<T>(id: string): Promise<T>
  createJsonFile(parent: string, name: string, data: unknown): Promise<string>
  updateJsonFile(id: string, data: unknown): Promise<void>
  deleteFile(id: string): Promise<void>
}

/** 공유 묶음 파일(받는 사람용)을 읽는다. 로그인 없이 공개 API 키로. 로컬 모드에서는 library/공유 묶음/<id>.json */
export async function fetchBundle<T>(id: string): Promise<T> {
  const params = new URLSearchParams(location.search)
  if (import.meta.env.DEV && params.has('fakeshare')) {
    const f = (window as unknown as { __fake?: { files: Map<string, { data: T }>; perm: Set<string> } }).__fake
    if (f?.perm.has(id)) return structuredClone(f.files.get(id)!.data)
    throw new Error('공유가 끝났거나 없는 묶음입니다')
  }
  const local = import.meta.env.VITE_LOCAL_LIBRARY as string | undefined
  if (params.has('local') || (local && !import.meta.env.VITE_GOOGLE_CLIENT_ID)) {
    const r = await fetch(`${local || `${import.meta.env.BASE_URL}library`}/${encodeURIComponent(SHARES_DIR)}/${encodeURIComponent(id)}.json`, { cache: 'no-cache' })
    if (!r.ok || !(r.headers.get('content-type') || '').includes('json')) throw new Error('공유가 끝났거나 없는 묶음입니다')
    return r.json()
  }
  const key = import.meta.env.VITE_GOOGLE_API_KEY as string | undefined
  if (!key) throw new Error('공유 보기 설정(VITE_GOOGLE_API_KEY)이 없습니다')
  const r = await fetch(`${API}/files/${encodeURIComponent(id)}?alt=media&key=${encodeURIComponent(key)}`, { cache: 'no-cache' })
  if (r.status === 403 || r.status === 404) throw new Error('공유가 끝났거나 없는 묶음입니다')
  if (!r.ok) throw new Error(`Drive 오류 ${r.status}`)
  return r.json()
}

/** 공유 링크로 연 앨범: 로그인 없이, 공유가 켜진 앨범 폴더 하나만 읽는다 (공개 API 키). */
export class PublicSource extends DriveBase {
  protected memoKey: string
  private folder: string
  private key: string

  constructor(folderId: string, key: string) {
    super()
    this.folder = folderId
    this.key = key
    this.memoKey = `pub:${folderId}`
  }

  protected async api(url: string): Promise<Response> {
    const r = await fetch(`${url}${url.includes('?') ? '&' : '?'}key=${encodeURIComponent(this.key)}`)
    if (r.status === 403 || r.status === 404) throw new Error('공유가 끝났거나 없는 앨범입니다')
    if (!r.ok) throw new Error(`Drive 오류 ${r.status}`)
    return r
  }

  protected async root() {
    return this.folder
  }

  /** 공유받은 영상도 구간만 받아 바로 재생: 서비스 워커가 로그인 토큰 대신 공개 API 키를 붙인다 */
  async video(path: string, size: number) {
    const f = await this.resolve(path)
    const ok = await videoWorker(async () => `key:${this.key}`)
    return ok ? `${import.meta.env.BASE_URL}video/${f.id}?size=${size}` : null
  }
}

/** 공유 링크(#/s/<폴더ID>)용 Source. 개발용 로컬 모드에서는 #/s/<앨범 폴더 경로> 로 같은 화면을 본다. */
export function makeSharedSource(id: string): Source {
  const params = new URLSearchParams(location.search)
  const local = import.meta.env.VITE_LOCAL_LIBRARY as string | undefined
  if (params.has('local') || (local && !import.meta.env.VITE_GOOGLE_CLIENT_ID)) {
    return new LocalSource(`${local || `${import.meta.env.BASE_URL}library`}/${id.replace(/^fold:/, '')}`)
  }
  const key = import.meta.env.VITE_GOOGLE_API_KEY as string | undefined
  if (!key) throw new Error('공유 보기 설정(VITE_GOOGLE_API_KEY)이 없습니다')
  return new PublicSource(id, key)
}

export function makeSource(): Source {
  const params = new URLSearchParams(location.search)
  const local = import.meta.env.VITE_LOCAL_LIBRARY as string | undefined
  if (params.has('local') || (local && !import.meta.env.VITE_GOOGLE_CLIENT_ID)) {
    return new LocalSource(local || `${import.meta.env.BASE_URL}library`)
  }
  return new DriveSource(
    import.meta.env.VITE_GOOGLE_CLIENT_ID as string,
    (import.meta.env.VITE_DRIVE_SCOPE as string) || 'https://www.googleapis.com/auth/drive.file',
    (import.meta.env.VITE_DRIVE_FOLDER as string) || 'Travel Library',
  )
}
