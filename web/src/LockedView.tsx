import { useEffect, useState } from 'react'
import { BundleView } from './BundleView'
import { isPin, isToken, openToken, type LockKind } from './lock'
import { Failed, Notice } from './Notice'
import { PinInput } from './Pin'
import { SharedView } from './SharedView'
import { BRAND } from './theme'
import type { Watch } from './SharedView'

type Opened = { kind: LockKind; id: string }
const KEY = 'memorium.open.'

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

  const link = `#/p/${token}`
  // 한 권 공유에 영상을 함께 넣었으면 '<앨범 폴더>~<영상 폴더>'
  const [folder, film] = opened?.id.split('~') ?? []
  if (opened)
    return opened.kind === 'b' ? (
      <BundleView id={opened.id} albumId={albumId} startPage={startPage} watch={watch} locked={link} />
    ) : (
      <SharedView id={folder} film={film} startPage={startPage} watch={watch} link={link} />
    )
  if (!isToken(token)) return <Failed error="공유 주소가 잘못되었습니다" />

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
      setOpened(r)
    } catch (e) {
      console.warn(e)
      setState('fail')
    }
  }

  return (
    <Notice title="비밀번호를 입력해 주세요" beta>
      <p>보낸 분이 알려 준 숫자 4자리입니다.</p>
      <form
        className="pin-form"
        onSubmit={(e) => {
          e.preventDefault()
          tryOpen(pin)
        }}
      >
        <PinInput
          id="open-pin"
          value={pin}
          autoFocus
          invalid={state === 'wrong'}
          onChange={(v) => {
            if (state === 'busy') return
            setPin(v)
            setState('')
            tryOpen(v) // 네 번째 숫자를 넣으면 바로 연다
          }}
        />
        <p className="error" role="alert">
          {state === 'wrong' && '비밀번호가 맞지 않습니다. 다시 넣어 주세요.'}
          {state === 'fail' && '이 브라우저에서는 열 수 없습니다. 크롬이나 사파리로 열어 주세요.'}
        </p>
        <button className="open" disabled={!isPin(pin) || state === 'busy'}>
          {state === 'busy' ? '여는 중…' : '앨범 열기'}
        </button>
      </form>
    </Notice>
  )
}
