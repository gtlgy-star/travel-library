import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { BundleView } from './BundleView'
import { isPin, isToken, openToken, type LockKind } from './lock'
import { Failed, Notice } from './Notice'
import { PinCells, PinLock } from './PinLock'
import { SharedView } from './SharedView'
import { BRAND } from './theme'
import type { Watch } from './SharedView'

type Opened = { kind: LockKind; id: string }
const KEY = 'memorium.open.'
const OPENING = 1850 // memorium.css 의 .unlock 움직임이 끝나는 때 (ms)
const LONGEST = 1500 // 인터넷이 느리면 이만큼만 기다리고 연다 (ms)
const themeColor = () => document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')

/** 비밀번호가 있는 공유 링크(#/p/<글자>): 맞게 넣으면 앨범이나 묶음을 연다. 그 창을 닫을 때까지는 다시 묻지 않는다. */
export function LockedView({ token, albumId, startPage, watch }: { token: string; albumId: string | null; startPage: number; watch?: Watch }) {
  const [opened, setOpened] = useState<Opened | null>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(KEY + token) ?? 'null')
    } catch {
      return null
    }
  })
  const [pin, setPin] = useState('')
  const [state, setState] = useState<'' | 'busy' | 'wrong' | 'fail'>('')

  useEffect(() => {
    if (!opened) document.title = BRAND
  }, [opened])

  // 맞으면: 구멍이 밝아진 채로 뒤에서 앨범을 준비하고(wait), 다 되면 자물쇠가 열리며 이 화면을 걷는다(go)
  const [leaving, setLeaving] = useState<'' | 'wait' | 'go'>('')
  const look = useRef<[string | undefined, string] | null>(null)
  useEffect(() => {
    if (leaving !== 'wait') return
    // 뒤 화면이 준비되고, 화면이 매끄럽게 그려지기 시작하면 움직인다 (처음 그리는 동안 움직이면 끊긴다)
    const since = performance.now()
    let last = since
    let smooth = 0
    let id = requestAnimationFrame(function check(now) {
      const ready = document.querySelector('.pv-intro .pv-cover img, .pv:not(:has(.pv-intro)), .reader, .set-title')
      smooth = ready && now - last < 34 ? smooth + 1 : 0
      last = now
      if (smooth >= 6 || now - since > LONGEST) setLeaving('go')
      else id = requestAnimationFrame(check)
    })
    return () => cancelAnimationFrame(id)
  }, [leaving])
  useEffect(() => {
    if (leaving !== 'go') return
    const t = window.setTimeout(() => {
      look.current = [document.documentElement.dataset.mem, themeColor()?.content ?? '']
      setLeaving('')
    }, OPENING)
    return () => clearTimeout(t)
  }, [leaving])
  // 이 화면이 걷히며 바탕색 표시를 지우므로, 뒤에 이미 펼쳐진 화면의 것을 되돌린다
  useLayoutEffect(() => {
    if (leaving || !look.current) return
    const [mem, color] = look.current
    look.current = null
    if (mem) document.documentElement.dataset.mem = mem
    themeColor()?.setAttribute('content', color)
  }, [leaving])

  const link = `#/p/${token}`
  // 한 권 공유에 영상을 함께 넣었으면 '<앨범 폴더>~<영상 폴더>'
  const [folder, film] = opened?.id.split('~') ?? []
  const view = !opened ? null : opened.kind === 'b' ? (
    <BundleView key="view" id={opened.id} albumId={albumId} startPage={startPage} watch={watch} locked={link} />
  ) : (
    <SharedView key="view" id={folder} film={film} startPage={startPage} watch={watch} link={link} />
  )
  if (!opened && !isToken(token)) return <Failed error="공유 주소가 잘못되었습니다" />

  const tryOpen = async (v: string) => {
    if (!isPin(v) || state === 'busy') return
    setState('busy')
    try {
      const r = await openToken(token, v)
      if (!r) {
        setPin('')
        setState('wrong')
        document.getElementById('open-pin')?.focus()
        return
      }
      try {
        sessionStorage.setItem(KEY + token, JSON.stringify(r))
      } catch {
        /* 기억하지 못하면 다음에 다시 묻는다 */
      }
      document.getElementById('open-pin')?.blur() // 휴대폰 자판을 내린다
      scrollTo(0, 0)
      setLeaving('wait')
      setOpened(r)
    } catch (e) {
      console.warn(e)
      setState('fail')
    }
  }

  const door = (
    <div className={`pin-door${leaving ? ' over' : ''}${leaving === 'go' ? ' unlock' : ''}`} key="door">
      <Notice beta>
        <PinLock bad={state === 'wrong'} level={pin.length / 3} ready={!!leaving} open={leaving === 'go'} />
        <h1>비밀번호를 입력해 주세요</h1>
        <form
          className="pin-form"
          onSubmit={(e) => {
            e.preventDefault()
            tryOpen(pin)
          }}
        >
          <PinCells
            id="open-pin"
            value={pin}
            invalid={state === 'wrong'}
            done={!!opened}
            onChange={(v) => {
              if (state === 'busy' || opened) return
              setPin(v)
              setState('')
              tryOpen(v) // 네 번째 숫자를 넣으면 바로 연다
            }}
          />
          {state === 'wrong' || state === 'fail' ? (
            <p className="error" role="alert">
              {state === 'wrong' ? '비밀번호가 맞지 않습니다. 다시 넣어 주세요.' : '이 브라우저에서는 열 수 없습니다. 크롬이나 사파리로 열어 주세요.'}
            </p>
          ) : (
            <p className="hint">보낸 분이 알려 준 숫자 4자리입니다.</p>
          )}
        </form>
      </Notice>
    </div>
  )
  return (
    <>
      {view}
      {(!opened || leaving) && door}
    </>
  )
}
