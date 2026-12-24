/**
 * 공유 링크 비밀번호 (숫자 4자리).
 * 링크에는 앨범 위치를 비밀번호로 암호화한 글자만 들어간다: #/p/<글자>. 맞는 비밀번호라야 위치가 풀린다.
 * 서버가 없어 틀린 횟수를 막지는 못한다. 링크가 다른 사람에게 넘어갔을 때를 위한 가벼운 잠금이다.
 */
export type LockKind = 's' | 'b' // 한 권 | 묶음
const SALT = 16
const ROUNDS = 600_000

export const isPin = (v: string) => /^\d{4}$/.test(v)

async function keyOf(pin: string, salt: Uint8Array<ArrayBuffer>) {
  const raw = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ROUNDS }, raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}
// 열쇠가 링크마다(salt) 다르고 한 번만 쓰이므로 iv 는 고정해도 된다
const algo = () => ({ name: 'AES-GCM', iv: new Uint8Array(12) })

export async function makeToken(kind: LockKind, id: string, pin: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT))
  const body = new Uint8Array(await crypto.subtle.encrypt(algo(), await keyOf(pin, salt), new TextEncoder().encode(kind + id)))
  return btoa(String.fromCharCode(...salt, ...body)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function bytesOf(token: string): Uint8Array<ArrayBuffer> | null {
  try {
    const b = Uint8Array.from(atob(token.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
    return b.length > SALT + 17 ? b : null
  } catch {
    return null
  }
}
export const isToken = (token: string) => !!bytesOf(token)

/** 비밀번호가 틀리면 null */
export async function openToken(token: string, pin: string): Promise<{ kind: LockKind; id: string } | null> {
  const b = bytesOf(token)
  if (!b) return null
  const key = await keyOf(pin, b.slice(0, SALT))
  try {
    const t = new TextDecoder().decode(await crypto.subtle.decrypt(algo(), key, b.slice(SALT)))
    return { kind: t[0] as LockKind, id: t.slice(1) }
  } catch {
    return null
  }
}

export const lockUrl = (token: string) => `${location.origin}${location.pathname}#/p/${token}`
