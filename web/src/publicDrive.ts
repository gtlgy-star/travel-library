/**
 * 공유받은 사람이 로그인 없이 Drive 파일을 받는 길.
 *
 * 공개 API 키로 파일을 많이 받으면 Google 이 그 인터넷(IP)을 잠시 막는다("automated queries").
 * 그래서 잘 보이던 앨범이 중간에 끊긴다. 사진은 길을 두 개 두고, 한 길이 막히면 다른 길로 받는다.
 *  - photo: 사진 전용 주소. 키를 쓰지 않으므로 사진은 이 길을 먼저 쓴다
 *  - key:   Drive API + 공개 키. 공유가 끝났는지(404)를 확실히 알 수 있는 길
 * 내려받기 주소(drive.usercontent.google.com)는 다른 웹사이트에서 부르면 403 이라 쓸 수 없다 (2026-12-27 확인).
 * 그래서 앨범 정보(JSON)와 영상은 key 뿐이다. 사진을 photo 로 옮겨 key 를 아끼는 것이 중요하다.
 */
export type Route = 'photo' | 'key'

const API = 'https://www.googleapis.com/drive/v3'
export const GONE = '공유가 끝났거나 없는 앨범입니다'
export const BLOCKED = 'Google이 잠시 연결을 막았습니다'

/** 한 바퀴를 다 실패하면 이만큼 쉬고 다시 (ms) */
const WAITS = [1000, 3000, 8000]
/** 막힌 길은 이 시간 동안 맨 뒤로 미룬다 */
const REST = 5 * 60_000
/** 이만큼 아무것도 오지 않으면(시작 전이든 받는 중이든) 다른 길로 */
const SLOW = 15_000
/** 한꺼번에 많이 부르면 더 빨리 막힌다 */
const AT_ONCE = 4

const blockedAt = new Map<Route, number>()
let running = 0
const line: (() => void)[] = []

async function turn<T>(work: () => Promise<T>, stop?: AbortSignal): Promise<T> {
  if (running >= AT_ONCE)
    await new Promise<void>((go, fail) => {
      line.push(go)
      stop?.addEventListener('abort', () => {
        const at = line.indexOf(go)
        if (at >= 0) line.splice(at, 1) // 이미 자리를 받았으면 아래 finally 가 돌려준다
        if (at >= 0) fail(stop.reason)
      })
    })
  else running++
  try {
    return await work()
  } finally {
    const next = line.shift()
    if (next) next() // 자리를 그대로 넘긴다
    else running--
  }
}

const pause = (ms: number, stop?: AbortSignal) =>
  new Promise<void>((done, fail) => {
    const t = setTimeout(done, ms)
    stop?.addEventListener('abort', () => (clearTimeout(t), fail(stop.reason)), { once: true })
  })

/** 조각이 올 때마다 시간을 다시 잰다: 느린 인터넷은 끊지 않고, 멈춘 연결은 끊는다 */
async function start(url: string, stop?: AbortSignal): Promise<Response> {
  const c = new AbortController()
  const off = () => c.abort(stop!.reason)
  if (stop?.aborted) off()
  stop?.addEventListener('abort', off, { once: true })
  let t = setTimeout(() => {}, 0)
  const wait = () => {
    clearTimeout(t)
    t = setTimeout(() => c.abort(new Error('느림')), SLOW)
  }
  wait()
  try {
    const r = await fetch(url, { signal: c.signal, credentials: 'omit' })
    if (!r.ok || !r.body) {
      clearTimeout(t)
      return r
    }
    wait()
    const watch = new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
      transform(chunk, out) {
        wait()
        out.enqueue(chunk)
      },
      flush: () => clearTimeout(t),
    })
    return new Response(r.body.pipeThrough(watch, { signal: c.signal }), { status: r.status, headers: r.headers })
  } catch (e) {
    clearTimeout(t)
    throw e
  }
}

export function routeUrl(route: Route, id: string, key: string) {
  const f = encodeURIComponent(id)
  if (route === 'photo') return `https://lh3.googleusercontent.com/d/${f}=s0`
  return `${API}/files/${f}?alt=media&key=${encodeURIComponent(key)}`
}

/** 받은 것이 정말 그 파일인지: 막히면 200 으로 안내 쪽(HTML)을 주기도 한다 */
function real(r: Response, photo: boolean) {
  const type = r.headers.get('content-type') || ''
  return photo ? /^image\//.test(type) : !/text\/html/.test(type)
}

/** 공유 파일 하나를 받는다. again: 막혔을 때 쉬었다 다시 묻는 횟수. read 까지 끝나야 성공으로 친다(받다가 끊겨도 다른 길로). */
export async function publicFile<T>(id: string, key: string, photo: boolean, read: (r: Response) => Promise<T>, stop?: AbortSignal, again = WAITS.length): Promise<T> {
  const all: Route[] = photo ? ['photo', 'key'] : ['key']
  for (let round = 0; ; round++) {
    let gone = false
    const rests = (r: Route) => Number(Date.now() - (blockedAt.get(r) ?? -REST) < REST)
    for (const route of [...all].sort((a, b) => rests(a) - rests(b))) {
      try {
        const got = await turn(async () => {
          const r = await start(routeUrl(route, id, key), stop)
          if (route === 'key' && r.status === 404) return { gone: true as const }
          if (!r.ok || !real(r, photo)) throw new Error(`${route} ${r.status}`)
          return { gone: false as const, value: await read(r) }
        }, stop)
        if (got.gone) {
          gone = true // 다른 길도 안 되면 끝난 공유로 본다
          continue
        }
        blockedAt.delete(route)
        return got.value
      } catch (e) {
        if (stop?.aborted) throw e
        blockedAt.set(route, Date.now())
      }
    }
    if (gone) throw new Error(GONE)
    if (round >= again) throw new Error(BLOCKED)
    await pause(WAITS[round], stop)
  }
}

/** 폴더 목록 같은 Drive API 요청: 다른 길이 없으므로 쉬었다가 다시 묻는다 */
export async function publicApi<T>(url: string, key: string, again = WAITS.length): Promise<T> {
  for (let round = 0; ; round++) {
    const got = await turn(async () => {
      const r = await start(`${url}${url.includes('?') ? '&' : '?'}key=${encodeURIComponent(key)}`)
      return r.status === 404 ? 'gone' : r.ok ? { data: (await r.json()) as T } : null
    }).catch(() => null)
    if (got === 'gone') throw new Error(GONE)
    if (got) return got.data
    if (round >= again) throw new Error(BLOCKED)
    await pause(WAITS[round])
  }
}

/** 공유가 켜져 있고 파일이 그대로인지 가볍게 묻는다. 막혔으면 null (모름) */
export async function askDrive(id: string, md5: string, key: string): Promise<'same' | 'changed' | 'gone' | null> {
  try {
    const r = await start(`${API}/files/${encodeURIComponent(id)}?fields=md5Checksum&key=${encodeURIComponent(key)}`)
    if (r.status === 404) return 'gone'
    return r.ok ? ((await r.json()).md5Checksum === md5 ? 'same' : 'changed') : null
  } catch {
    return null
  }
}

/** 시험용: 막힌 길 기억을 지운다 */
export const forget = () => blockedAt.clear()
