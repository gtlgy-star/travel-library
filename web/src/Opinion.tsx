import { useEffect, useRef, useState } from 'react'
import { SLOGAN } from './theme'

/**
 * 의견 보내기. 사용자가 만든 Google 설문 '메모리담 의견'으로 보낸다 (2026-12-26 사용자 결정).
 * 의견이 오면 사용자에게 메일이 가고 Google 시트에 쌓인다. 설문에서 두 질문을 지우고 새로 만들면 번호가 바뀌므로 아래도 고쳐야 한다.
 */
const FORM = 'https://docs.google.com/forms/d/e/1FAIpQLSc6r0DF0KHMhHz4tjvUuMWtMF8bn0Sjn7PImPWA5lVonLQbGA/formResponse'
const TEXT = 'entry.1410653371'
const NAME = 'entry.1564463595'

export function Opinion() {
  const [text, setText] = useState('')
  const [name, setName] = useState('')
  const [state, setState] = useState<'' | 'busy' | 'sent' | 'fail'>('')
  const thanks = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (state !== 'sent') return
    thanks.current?.focus({ preventScroll: true })
    thanks.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [state])

  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!text.trim() || state === 'busy') return
    setState('busy')
    try {
      // Google 설문은 답을 읽지 못하게 막아 두었다(no-cors): 인터넷이 끊겨 못 보낸 것만 알 수 있다
      await fetch(FORM, { method: 'POST', mode: 'no-cors', body: new URLSearchParams({ [TEXT]: text.trim(), [NAME]: name.trim() }) })
      setText('')
      setState('sent')
    } catch {
      setState('fail')
    }
  }

  if (state === 'sent')
    return (
      <div className="thanks" role="status" tabIndex={-1} ref={thanks}>
        <svg viewBox="0 0 48 48" aria-hidden="true">
          <circle cx="24" cy="24" r="21" pathLength="1" />
          <path d="M15 24.5l6.5 6.5L33.5 18" pathLength="1" />
        </svg>
        <h2>소중한 의견, 진심으로 감사합니다.</h2>
        <p>
          보내 주신 이야기를 하나하나 읽고,
          <br />
          더 좋은 메모리담을 만드는 데 담겠습니다.
        </p>
        <p className="thanks-slogan">{SLOGAN}</p>
        <button onClick={() => setState('')}>의견 하나 더 보내기</button>
      </div>
    )
  return (
    <form className="opinion" onSubmit={send}>
      <h2 id="opinion-title">의견 보내기</h2>
      <p>좋았던 점이나 불편했던 점, 바라는 점을 편하게 들려주세요.</p>
      <textarea aria-labelledby="opinion-title" rows={5} maxLength={3000} value={text} placeholder="예: 글자가 조금 더 컸으면 좋겠어요" onChange={(e) => setText(e.target.value)} />
      <input type="text" aria-label="이름 (적지 않아도 됩니다)" autoComplete="off" maxLength={40} value={name} placeholder="이름 (적지 않아도 됩니다)" onChange={(e) => setName(e.target.value)} />
      {state === 'fail' && (
        <p className="error" role="alert">
          보내지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요. 적은 글은 그대로 있습니다.
        </p>
      )}
      <button className="open" disabled={!text.trim() || state === 'busy'}>
        {state === 'busy' ? '보내는 중…' : '의견 보내기'}
      </button>
      <p className="note">Google 설문으로 전해지며, 메모리담을 만드는 사람만 볼 수 있습니다.</p>
    </form>
  )
}
