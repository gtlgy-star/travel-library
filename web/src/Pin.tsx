import { useState } from 'react'
import { Dialog } from './Dialog'
import { isPin } from './lock'

/** 숫자 4자리 입력칸 */
export function PinInput({ id, value, onChange, autoFocus, invalid }: { id: string; value: string; onChange: (v: string) => void; autoFocus?: boolean; invalid?: boolean }) {
  return (
    <input
      id={id}
      className="out-input pin-input"
      type="text"
      inputMode="numeric"
      autoComplete="off"
      placeholder="0000"
      aria-label="비밀번호 숫자 4자리"
      aria-invalid={invalid}
      autoFocus={autoFocus}
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 4))}
    />
  )
}

/** 공유하는 사람이 비밀번호를 정하는 창 */
export function PinDialog({
  initial,
  change,
  action,
  onSubmit,
  onClose,
}: {
  initial?: string
  /** 이미 보낸 링크가 있을 때 */
  change?: boolean
  action: string
  onSubmit: (pin: string) => Promise<void>
  onClose: () => void
}) {
  const [pin, setPin] = useState(initial ?? '')
  const [busy, setBusy] = useState(false)
  const go = async () => {
    if (!isPin(pin) || busy) return
    setBusy(true)
    await onSubmit(pin).catch(() => {}) // 오류 문장은 shares.error 로 보인다
    setBusy(false)
  }
  return (
    <Dialog
      title={change ? '비밀번호 바꾸기' : '비밀번호 정하기'}
      locked={busy}
      onClose={onClose}
      actions={
        <>
          <button className="btn ghost" disabled={busy} onClick={onClose}>
            취소
          </button>
          <button className="btn primary" disabled={busy || !isPin(pin)} onClick={go}>
            {busy ? '저장하는 중…' : action}
          </button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          go()
        }}
      >
        <p className="out-note dim" style={{ marginTop: 0 }}>
          앨범을 열 때 물어볼 숫자 4자리를 정해 주세요.
        </p>
        <PinInput id="share-pin" value={pin} onChange={setPin} autoFocus />
      </form>
      {change && <p className="out-note dim">바꾸면 새 링크가 만들어집니다. 이미 보낸 링크는 예전 비밀번호로 계속 열리니, 막으려면 공유를 꺼 주세요.</p>}
    </Dialog>
  )
}
