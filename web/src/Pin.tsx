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

/** 앨범만 보낼지, 영상도 함께 보낼지. film: 영상의 이름('영상·쇼츠') */
export function FilmChoice({ film, on, onChange }: { film: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <fieldset className="film-pick">
      <legend>무엇을 공유할까요?</legend>
      {[false, true].map((v) => (
        <label key={String(v)}>
          <input type="radio" name="film-pick" checked={on === v} onChange={() => onChange(v)} />
          {v ? `앨범과 ${film}` : '앨범만'}
        </label>
      ))}
    </fieldset>
  )
}

/** 공유하는 사람이 비밀번호를 정하는 창. 영상이 딸린 앨범이면 영상도 보낼지 함께 고른다 */
export function PinDialog({
  initial,
  change,
  action,
  film,
  withFilm = false,
  onSubmit,
  onClose,
}: {
  initial?: string
  /** 이미 보낸 링크가 있을 때 */
  change?: boolean
  action: string
  /** 이 앨범에 딸린 영상의 이름 (없으면 고르기도 없다) */
  film?: string | null
  withFilm?: boolean
  onSubmit: (pin: string, withFilm: boolean) => Promise<void>
  onClose: () => void
}) {
  const [pin, setPin] = useState(initial ?? '')
  const [movie, setMovie] = useState(withFilm)
  const [busy, setBusy] = useState(false)
  const go = async () => {
    if (!isPin(pin) || busy) return
    setBusy(true)
    await onSubmit(pin, movie).catch(() => {}) // 오류 문장은 shares.error 로 보인다
    setBusy(false)
  }
  return (
    <Dialog
      title={film ? (change ? '공유 바꾸기' : '공유하기') : change ? '비밀번호 바꾸기' : '비밀번호 정하기'}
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
        {film && <FilmChoice film={film} on={movie} onChange={setMovie} />}
        <p className="out-note dim" style={{ marginTop: film ? 18 : 0 }}>
          앨범을 열 때 물어볼 숫자 4자리를 정해 주세요.
        </p>
        <PinInput id="share-pin" value={pin} onChange={setPin} autoFocus={!film} />
      </form>
      {change && film && withFilm && !movie && <p className="out-note dim">이미 보낸 링크에서도 영상은 더 보이지 않습니다.</p>}
      {change && film && !withFilm && movie && <p className="out-note dim">영상은 새 링크에서만 보입니다. 저장한 뒤 새 링크를 다시 보내 주세요.</p>}
      {change && <p className="out-note dim">바꾸면 새 링크가 만들어집니다. 이미 보낸 링크는 예전 비밀번호로 계속 열리니, 막으려면 공유를 꺼 주세요.</p>}
    </Dialog>
  )
}
