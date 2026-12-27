/**
 * 공유 앨범의 암호화 사본 읽기. 사이트와 같은 곳(m/)에 있어서 Google 이 막아도 앨범이 열린다.
 * 만드는 쪽은 engine/photobook/mirror.py. 형식을 바꾸면 둘을 같이 고친다.
 * 열쇠는 Drive 폴더 ID 에서 만든다: 비밀번호 링크를 푼 사람만 읽을 수 있다. 어디서든 실패하면 null 이고, 그때는 Drive 에서 받는다.
 */
export interface MirrorFile {
  id: string
  md5: string
  /** 사본의 파일 이름. 없으면 Drive 에만 있다 */
  n?: string
}
export interface Mirror {
  /** 공유가 살아 있는지 Drive 에 물어볼 파일 */
  head: string
  /** 화면은 './pages/p000.webp' 처럼도 부른다 */
  find(path: string): MirrorFile | undefined
  read(path: string): Promise<ArrayBuffer | null>
}

const utf8 = (s: string) => new TextEncoder().encode(s)
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')
const tidy = (path: string) => path.split('/').filter((x) => x && x !== '.').join('/')
/** 사본이 이만큼 답이 없으면 Drive 로 (ms) */
const SLOW = 10_000

async function derive(secret: string) {
  const base = await crypto.subtle.importKey('raw', utf8(secret), 'HKDF', false, ['deriveBits', 'deriveKey'])
  const how = (info: string) => ({ name: 'HKDF', hash: 'SHA-256', salt: utf8('memoridam-mirror-v1'), info: utf8(info) })
  const [dir, key] = await Promise.all([
    crypto.subtle.deriveBits(how('dir'), base, 256),
    crypto.subtle.deriveKey(how('key'), base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']),
  ])
  return { room: hex(dir).slice(0, 32), key }
}

export async function openMirror(secret: string, base: string): Promise<Mirror | null> {
  try {
    const { room, key } = await derive(secret)
    const get = async (name: string, cache: RequestCache) => {
      const r = await fetch(`${base}m/${room}/${name}`, { cache, signal: AbortSignal.timeout(SLOW) })
      if (!r.ok) throw new Error(String(r.status))
      const b = await r.arrayBuffer()
      return crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12), additionalData: utf8(name) }, key, b.slice(12))
    }
    const { schema, head, files } = JSON.parse(new TextDecoder().decode(await get('index', 'no-cache')))
    if (schema !== 1 || !files?.[head]) return null
    const find = (path: string): MirrorFile | undefined => files[tidy(path)]
    return {
      head,
      find,
      // 이름이 내용마다 다르므로 오래 기억해도 옛 쪽이 섞이지 않는다
      read: async (path) => {
        const n = find(path)?.n
        return n ? get(n, 'force-cache').catch(() => null) : null
      },
    }
  } catch {
    return null
  }
}
