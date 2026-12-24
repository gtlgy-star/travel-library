/**
 * 휴대폰의 뒤로 가기: 확대나 떠 있는 창이 있으면 앨범에서 나가지 않고 맨 위 것부터 하나씩 닫는다.
 * 떠 있는 것마다 방문 기록에 같은 주소를 하나씩 얹어 두고(over = 몇 번째인지), 화면의 버튼으로 닫으면 그 기록도 걷어 낸다.
 * 크롬은 사용자가 누르지 않았는데 얹은 기록을 뒤로 가기에서 건너뛰므로, onBack 은 누르거나 손을 뗀 다음에 부른다.
 */
const stack: { close: () => void }[] = []
let going = false // 우리가 부른 history.go() 를 기다리는 중
let timer = 0
let giveUp = 0

const depth = () => (history.state as { over?: number } | null)?.over ?? 0

function sync(ms = 0) {
  clearTimeout(timer)
  timer = window.setTimeout(() => {
    if (going) return
    while (depth() < stack.length) history.pushState({ over: depth() + 1 }, '')
    if (depth() > stack.length) {
      going = true
      history.go(stack.length - depth())
      giveUp = window.setTimeout(() => {
        // 되돌아갈 기록이 없는 경우: 표시만 지운다
        going = false
        history.replaceState(null, '')
        sync()
      }, 800)
    }
  }, ms)
}

window.addEventListener('popstate', () => {
  if (going) {
    going = false
    clearTimeout(giveUp)
  } else {
    stack
      .slice(depth())
      .reverse()
      .forEach((s) => s.close())
  }
  sync(60) // 닫힌 것이 화면에서 빠진 다음에 맞춘다 (닫지 않고 버틴 창이 있으면 기록을 다시 얹는다)
})
if (depth()) sync() // 확대한 채 새로 읽은 경우: 남은 기록을 걷어 낸다

/** 뒤로 가기로 닫을 것을 등록한다. 돌려주는 함수를 부르면 등록을 뺀다 */
export function onBack(close: () => void) {
  const me = { close }
  stack.push(me)
  sync()
  return () => {
    stack.splice(stack.indexOf(me), 1)
    sync()
  }
}
