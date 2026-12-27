// 실행: npm test  (공유받은 앨범이 Google 에 막혔을 때 다른 길로 받는지. 실제 인터넷은 쓰지 않는다)
import assert from 'node:assert/strict'
import { beforeEach, mock, test } from 'node:test'
import { BLOCKED, forget, GONE, publicApi, publicFile } from '../src/publicDrive.ts'

type Kind = 'photo' | 'key'
const kind = (u: string): Kind => (u.includes('lh3.') ? 'photo' : 'key')
const ok = () => new Response('ok', { headers: { 'content-type': 'image/webp' } })
const cut = (): Response => {
  throw new TypeError('Failed to fetch') // 막혔을 때 브라우저가 실제로 보는 모습
}
let asked: Kind[] = []
let busy = 0
let most = 0
function google(answer: (k: Kind, n: number) => Response) {
  asked = []
  globalThis.fetch = (async (u: string) => {
    asked.push(kind(u))
    most = Math.max(most, ++busy)
    await Promise.resolve()
    busy--
    return answer(kind(u), asked.length)
  }) as typeof fetch
}
const text = (r: Response) => r.text()
/** 쉬는 시간을 건너뛰며 끝까지 기다린다 */
async function skip<T>(p: Promise<T>): Promise<T> {
  let done = false
  p.then(() => (done = true), () => (done = true))
  for (let i = 0; !done; i++) {
    if (i > 300) throw new Error('끝나지 않음')
    for (let i = 0; i < 30; i++) await Promise.resolve()
    await new Promise((r) => setImmediate(r))
    mock.timers.tick(1000)
  }
  return p
}
beforeEach(() => {
  forget()
  mock.timers.reset()
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1e12 })
})

test('사진은 공개 키를 쓰지 않는 길로 먼저 받는다', async () => {
  google(ok)
  assert.equal(await publicFile('a', 'K', true, text), 'ok')
  assert.deepEqual(asked, ['photo'])
})
test('공개 키가 막혀도 사진은 받는다', async () => {
  google((k) => (k === 'key' ? cut() : ok()))
  for (const id of 'abcdef') assert.equal(await publicFile(id, 'K', true, text), 'ok')
  assert.ok(!asked.includes('key'))
})
test('앨범 정보는 공개 키로만 받고, 잠깐 막히면 다시 묻는다', async () => {
  google((_, n) => (n <= 2 ? cut() : ok()))
  assert.equal(await skip(publicFile('a', 'K', false, text)), 'ok')
  assert.deepEqual(asked, ['key', 'key', 'key'])
})
test('막힌 길은 한동안 맨 뒤로 미룬다', async () => {
  google((k) => (k === 'photo' ? new Response('', { status: 429 }) : ok()))
  await publicFile('a', 'K', true, text)
  await publicFile('b', 'K', true, text)
  assert.deepEqual(asked, ['photo', 'key', 'key'])
})
test('200 으로 온 안내 쪽(HTML)은 사진으로 치지 않는다', async () => {
  google((k) => (k === 'photo' ? new Response('sorry', { headers: { 'content-type': 'text/html' } }) : ok()))
  assert.equal(await publicFile('a', 'K', true, text), 'ok')
})
test('403 은 끝난 공유가 아니라 막힌 것으로 본다', async () => {
  google(() => new Response('', { status: 403 }))
  await assert.rejects(skip(publicFile('a', 'K', false, text)), { message: BLOCKED })
  await assert.rejects(skip(publicApi('https://www.googleapis.com/x?q=1', 'K')), { message: BLOCKED })
})
test('지난번 사본이 있으면(again 0) 기다리지 않고 바로 알린다', async () => {
  google(cut)
  await assert.rejects(publicFile('a', 'K', false, text, undefined, 0), { message: BLOCKED })
  await assert.rejects(publicApi('https://www.googleapis.com/x?q=1', 'K', 0), { message: BLOCKED })
  assert.equal(asked.length, 2)
})
test('공개 키가 404 여도 사진 길로 되면 보여 준다', async () => {
  google((k, n) => (k === 'photo' ? (n === 1 ? cut() : ok()) : new Response('', { status: n === 2 ? 200 : 404, headers: { 'content-type': 'image/webp' } })))
  await publicFile('a', 'K', true, text) // photo 가 막힌 것으로 기억된다
  assert.equal(await publicFile('b', 'K', true, text), 'ok')
  assert.deepEqual(asked, ['photo', 'key', 'key', 'photo'])
})
test('받는 중에 멈춘 연결은 끊고, 줄 선 다른 사진은 계속 받는다', async () => {
  google((_, n) => (n <= 4 ? new Response(new ReadableStream({ start: (c) => c.enqueue(new Uint8Array(3)) }), { headers: { 'content-type': 'image/webp' } }) : ok()))
  const all = Promise.all(Array.from({ length: 8 }, (_, i) => publicFile(`s${i}`, 'K', true, text)))
  assert.deepEqual(new Set(await skip(all)), new Set(['ok']))
})
test('줄 서 있는 동안 취소하면 바로 빠진다', async () => {
  google(ok)
  let open = () => {}
  const hold = new Promise<void>((r) => (open = r))
  const four = Array.from({ length: 4 }, (_, i) => publicFile(`h${i}`, 'K', true, async (r) => (await hold, r.text())))
  const c = new AbortController()
  const late = publicFile('x', 'K', true, text, c.signal)
  setImmediate(() => c.abort(new Error('취소')))
  await assert.rejects(late, { message: '취소' })
  open()
  await Promise.all(four)
  assert.equal(await publicFile('y', 'K', true, text), 'ok')
})
test('사진 자리에 온 JSON, 목록 자리에 온 HTML 은 받은 것으로 치지 않는다', async () => {
  google((k) => (k === 'photo' ? Response.json({ error: 1 }) : ok()))
  assert.equal(await publicFile('a', 'K', true, text), 'ok')
  google((_, n) => (n === 1 ? new Response('<html>') : Response.json({ files: [] })))
  assert.deepEqual(await skip(publicApi('https://www.googleapis.com/x?q=1', 'K')), { files: [] })
})
test('공유가 끝났으면(404) 되풀이하지 않고 바로 알린다', async () => {
  google((k) => new Response('', { status: k === 'key' ? 404 : 500 }))
  await assert.rejects(publicFile('a', 'K', true, text), { message: GONE })
  assert.deepEqual(asked, ['photo', 'key'])
})
test('잠깐 다 막혔다가 풀리면 저절로 이어진다', async () => {
  google((_, n) => (n <= 3 ? cut() : ok()))
  assert.equal(await skip(publicFile('a', 'K', true, text)), 'ok')
})
test('한꺼번에 4개까지만 부르고, 모두 끝난다', async () => {
  google(ok)
  most = 0
  const all = await Promise.all(Array.from({ length: 30 }, (_, i) => publicFile(`f${i}`, 'K', true, text)))
  assert.equal(all.length, 30)
  assert.ok(most <= 4, `동시에 ${most}개`)
})
