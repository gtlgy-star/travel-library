// 엔진(engine/photobook/mirror.py)이 만든 견본을 화면 코드가 푸는지 본다
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { openMirror } from '../src/mirror.ts'

const sample = JSON.parse(readFileSync(new URL('mirror.sample.json', import.meta.url), 'utf8')) as { secret: string; files: Record<string, string> }
function site(files: Record<string, string>) {
  globalThis.fetch = (async (u: string) => {
    const b = files[u.replace('/x/m/', '')]
    return b ? new Response(Buffer.from(b, 'hex')) : new Response('<html>', { status: 404 })
  }) as typeof fetch
}
const text = (b: ArrayBuffer | null) => b && new TextDecoder().decode(b)

test('폴더 ID 를 알면 읽고, 사이트에 없는 큰 사진은 번호만 안다', async () => {
  site(sample.files)
  const m = (await openMirror(sample.secret, '/x/'))!
  assert.equal(text(await m.read('pages/p000.webp')), 'page0')
  assert.equal(text(await m.read('./pages/p000.webp')), 'page0') // 공유 화면이 부르는 모양
  assert.deepEqual(JSON.parse(text(await m.read('album.json'))!), { title: '견본' })
  assert.equal(await m.read('photos/a.webp'), null)
  assert.equal(m.find('./photos/a.webp')?.id, 'id-photos/a.webp')
})
test('다른 ID 로는 열 수 없다', async () => {
  site(sample.files)
  assert.equal(await openMirror('folder-2', '/x/'), null)
})
test('깨지거나 바뀐 파일은 쓰지 않는다', async () => {
  const bad = Object.fromEntries(Object.entries(sample.files).map(([n, b]) => [n, n.endsWith('/index') ? b : b.slice(0, -2) + (b.endsWith('00') ? '01' : '00')]))
  site(bad)
  const m = (await openMirror(sample.secret, '/x/'))!
  assert.equal(await m.read('pages/p000.webp'), null)
})
