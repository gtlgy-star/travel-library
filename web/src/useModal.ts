import { useEffect, useRef } from 'react'
import { onBack } from './backstack'

const opened: object[] = []

/**
 * 화면 위에 뜬 창: Esc 나 휴대폰의 뒤로 가기로 맨 위 창만 닫고, Tab 이 창 밖으로 나가지 않게 한다.
 * 닫으면 창을 열기 전에 있던 자리로 초점을 돌려준다.
 */
export function useModal(onClose: () => void) {
  const box = useRef<HTMLDivElement>(null)
  const close = useRef(onClose)
  useEffect(() => {
    close.current = onClose
  }, [onClose])
  useEffect(() => {
    const me = {}
    opened.push(me)
    const before = document.activeElement
    if (!box.current?.contains(before)) box.current?.focus({ preventScroll: true })
    // 뒤에 있는 화면의 단축키보다 먼저 받는다
    const key = (e: KeyboardEvent) => {
      if (opened[opened.length - 1] !== me) return
      if (e.key === 'Escape') {
        e.stopImmediatePropagation()
        close.current()
      } else if (e.key === 'Tab' && box.current) {
        const all = [...box.current.querySelectorAll<HTMLElement>('button, a[href], input, select, video')].filter(
          (x) => !x.hasAttribute('disabled') && x.offsetParent !== null,
        )
        const at = all.indexOf(document.activeElement as HTMLElement)
        if (!all.length || at < 0 || at === (e.shiftKey ? 0 : all.length - 1)) {
          e.preventDefault()
          all[e.shiftKey ? all.length - 1 : 0]?.focus()
        }
      }
    }
    window.addEventListener('keydown', key, true)
    const off = onBack(() => close.current())
    return () => {
      off()
      window.removeEventListener('keydown', key, true)
      opened.splice(opened.indexOf(me), 1)
      if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true })
    }
  }, [])
  return box
}
