/**
 * 휴대폰의 뒤로 가기: 확대나 떠 있는 창이 있으면 앨범에서 나가지 않고 맨 위 것부터 하나씩 닫는다.
 * 무언가 떠 있는 동안에만 방문 기록에 같은 주소를 하나 더 얹어 두고, 화면의 버튼으로 닫으면 그 기록도 걷어 낸다.
 */
const OVER = 'over' // 우리가 얹은 기록이라는 표시
const stack: { close: () => void }[] = []
let pushed = false
let going = false // 우리가 부른 history.back() 을 기다리는 중
let timer = 0

function sync() {
  clearTimeout(timer)
  timer = window.setTimeout(() => {
    if (going) return
    if (stack.length && !pushed) {
      pushed = true
      history.pushState(OVER, '')
    } else if (!stack.length && pushed) {
      pushed = false
      if (history.state !== OVER) return // 창을 닫으며 다른 화면으로 옮겼으면 되돌리지 않는다
      going = true
      history.back()
      setTimeout(settle, 500) // popstate 가 오지 않는 경우
    }
  }, 0)
}
function settle() {
  if (!going) return
  going = false
  sync()
}

window.addEventListener('popstate', () => {
  if (going) return settle()
  if (!pushed) return
  pushed = false
  stack[stack.length - 1]?.close()
  sync()
})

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
