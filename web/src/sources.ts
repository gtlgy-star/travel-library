/**
 * 앨범 데이터 읽기.
 *  - DriveSource : Google Drive 의 'Travel Library' 폴더 (로그인한 본인만 접근). 배포용.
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
}

const memo = new Map<string, Promise<string>>()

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
    const key = `local:${path}`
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

export class DriveSource implements Source {
  kind = 'drive' as const
  private token: string | null = null
  private expires = 0
  private client: { requestAccessToken(o?: { prompt?: string }): void } | null = null
  private pending: { resolve: (t: string) => void; reject: (e: Error) => void } | null = null
  private folders = new Map<string, Promise<Map<string, DriveFile>>>()
  private rootId: Promise<string> | null = null
  private clientId: string
  private scope: string
  private rootName: string

  constructor(clientId: string, scope: string, rootName: string) {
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
    sessionStorage.removeItem(TOKEN_KEY)
  }

  private async authFetch(url: string): Promise<Response> {
    if (!this.signedIn) await this.signIn(false)
    let r = await fetch(url, { headers: { Authorization: `Bearer ${this.token}` } })
    if (r.status === 401) {
      await this.signIn(false)
      r = await fetch(url, { headers: { Authorization: `Bearer ${this.token}` } })
    }
    if (!r.ok) throw new Error(`Drive 오류 ${r.status}`)
    return r
  }

  private list(folderId: string): Promise<Map<string, DriveFile>> {
    if (!this.folders.has(folderId)) {
      this.folders.set(
        folderId,
        (async () => {
          const out = new Map<string, DriveFile>()
          let pageToken = ''
          do {
            const q = encodeURIComponent(`'${folderId}' in parents and trashed=false`)
            const fields = encodeURIComponent('nextPageToken,files(id,name,mimeType,md5Checksum,modifiedTime)')
            const r = await this.authFetch(`${API}/files?q=${q}&fields=${fields}&pageSize=1000&pageToken=${pageToken}`)
            const data = await r.json()
            for (const f of data.files as DriveFile[]) out.set(f.name, f)
            pageToken = data.nextPageToken || ''
          } while (pageToken)
          return out
        })(),
      )
    }
    return this.folders.get(folderId)!
  }

  private root(): Promise<string> {
    if (!this.rootId) {
      this.rootId = (async () => {
        const q = encodeURIComponent(`name='${this.rootName.replace(/'/g, "\\'")}' and mimeType='${FOLDER}' and trashed=false`)
        const r = await this.authFetch(`${API}/files?q=${q}&fields=files(id,name)&spaces=drive`)
        const files = (await r.json()).files as DriveFile[]
        if (!files.length) throw new Error(`Drive 에 '${this.rootName}' 폴더가 없습니다`)
        return files[0].id
      })()
    }
    return this.rootId
  }

  private async resolve(path: string): Promise<DriveFile> {
    let folder = await this.root()
    const parts = path.split('/')
    for (let i = 0; i < parts.length; i++) {
      const f = (await this.list(folder)).get(parts[i])
      if (!f) throw new Error(`없는 파일: ${path}`)
      if (i === parts.length - 1) return f
      folder = f.id
    }
    throw new Error(path)
  }

  /** 서재 목록·앨범 정보는 매번 새로 (새 앨범 자동 반영) */
  async json<T>(path: string): Promise<T> {
    if (path === 'albums.json') this.folders.clear()
    const f = await this.resolve(path)
    const r = await this.authFetch(`${API}/files/${f.id}?alt=media`)
    return r.json()
  }

  private async blob(path: string): Promise<Blob> {
    const f = await this.resolve(path)
    const key = `https://drive-cache.local/${f.id}/${f.md5Checksum || f.modifiedTime || ''}`
    const cache = 'caches' in window ? await caches.open('tpb-images-v1') : null
    const hit = cache && (await cache.match(key))
    if (hit) return hit.blob()
    const r = await this.authFetch(`${API}/files/${f.id}?alt=media`)
    const b = await r.blob()
    cache?.put(key, new Response(b, { headers: { 'Content-Type': b.type } })).catch(() => {})
    return b
  }

  image(path: string) {
    const key = `drive:${path}`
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
