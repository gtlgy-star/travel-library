/**
 * 영상만 맡는 서비스 워커. 다른 요청에는 손대지 않는다 (저장도 하지 않는다).
 * <video> 는 로그인 정보를 붙여 요청할 수 없어서, video/<Drive 파일 ID>?size=<크기> 요청을 받아
 * 화면에서 토큰을(공유받은 사람은 공개 API 키를) 얻어 붙이고 필요한 구간만 Drive 에서 받아 흘려보낸다.
 * 토큰은 주소에도, 저장소에도, 이 파일의 변수에도 남기지 않는다.
 */
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))

const HERE = new URL('video/', self.registration.scope).href

self.addEventListener('fetch', (e) => {
  if (!e.request.url.startsWith(HERE)) return
  e.respondWith(play(e).catch(() => new Response('', { status: 502 })))
})

function askToken(client) {
  return new Promise((resolve, reject) => {
    const ch = new MessageChannel()
    const t = setTimeout(() => reject(new Error('token')), 15000)
    ch.port1.onmessage = (m) => {
      clearTimeout(t)
      if (m.data) resolve(m.data)
      else reject(new Error('token'))
    }
    client.postMessage('drive-token', [ch.port2])
  })
}

async function play(e) {
  const url = new URL(e.request.url)
  const id = url.href.slice(HERE.length).split('?')[0]
  const size = Number(url.searchParams.get('size'))
  if (!/^[\w-]{10,}$/.test(id) || !(size > 0)) return new Response('', { status: 400 })
  const client = (e.clientId && (await self.clients.get(e.clientId))) || (await self.clients.matchAll({ type: 'window' }))[0]
  if (!client) return new Response('', { status: 401 })

  const m = /^bytes=(\d+)-(\d*)$/.exec(e.request.headers.get('range') || '')
  const from = m ? Number(m[1]) : 0
  const to = Math.min(m && m[2] ? Number(m[2]) : size - 1, size - 1)
  if (from > to) return new Response('', { status: 416, headers: { 'Content-Range': `bytes */${size}` } })

  const pass = await askToken(client)
  const key = pass.startsWith('key:') && pass.slice(4)
  const r = await fetch(`https://www.googleapis.com/drive/v3/files/${id}?alt=media${key ? `&key=${encodeURIComponent(key)}` : ''}`, {
    headers: { ...(key ? {} : { Authorization: `Bearer ${pass}` }), Range: `bytes=${from}-${to}` },
    signal: e.request.signal,
    cache: 'no-store',
  })
  if (!r.ok) return new Response('', { status: r.status })
  // 구간을 무시하고 처음부터 보내면 화면이 어긋나므로 쓰지 않는다
  if (r.status !== 206 && from > 0) return new Response('', { status: 502 })
  const headers = {
    'Content-Type': 'video/mp4',
    'Accept-Ranges': 'bytes',
    'Content-Length': String(to - from + 1),
    'Cache-Control': 'no-store',
  }
  if (m) headers['Content-Range'] = `bytes ${from}-${to}/${size}`
  return new Response(r.body, { status: m ? 206 : 200, headers })
}
