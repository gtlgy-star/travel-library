/**
 * 새 버전이 올라왔으면 바로 새 화면으로 바꾼다.
 * 배포한 곳(GitHub Pages)이 첫 화면을 10분 동안 기억하게 해서, 확인하지 않으면 그동안 옛 화면이 보인다.
 * 주소(앨범·쪽)와 비밀번호를 푼 상태는 새로 읽어도 그대로 남는다.
 */
const KEY = 'memorium.fresh'
const EVERY = 60_000
let last = 0

const busy = () =>
  !!document.fullscreenElement ||
  !!document.querySelector('.out-dlg, .pv-sheet, .zoom, .mag, .im, .vid') ||
  [...document.querySelectorAll<HTMLInputElement>('input:not([type=range], [type=checkbox])')].some((i) => i.value) // 비밀번호를 치는 중

async function check() {
  if (Date.now() - last < EVERY) return
  last = Date.now()
  try {
    const r = await fetch(location.pathname, { cache: 'no-cache' })
    if (!r.ok) return
    const files = [...new Set((await r.text()).match(/assets\/index-[\w-]+\.(?:js|css)/g) ?? [])]
    if (!files.length || files.every((f) => document.querySelector(`[src$="${f}"], [href$="${f}"]`))) return
    const next = files.join()
    // 같은 버전으로는 한 번만 새로 읽는다 (되풀이 방지)
    if (busy() || sessionStorage.getItem(KEY) === next) return
    sessionStorage.setItem(KEY, next)
    location.reload()
  } catch {
    /* 인터넷이 끊겼거나 저장을 막은 브라우저: 지금 화면 그대로 */
  }
}

export function keepFresh() {
  check()
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') check()
  })
}
