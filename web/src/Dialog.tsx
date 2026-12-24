import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useModal } from './useModal'

/** 가운데(휴대폰은 아래)에 뜨는 창. 서재·앨범 화면의 색을 그대로 물려받도록 그 화면 맨 위에 붙인다. */
export function Dialog({
  title,
  locked,
  onClose,
  actions,
  foot,
  children,
}: {
  title: string
  /** 저장·준비 중: 닫지 못하게 */
  locked?: boolean
  onClose: () => void
  actions: ReactNode
  foot?: ReactNode
  children: ReactNode
}) {
  const close = () => !locked && onClose()
  const box = useModal(close)
  return createPortal(
    <div className="out-backdrop" onClick={close}>
      <div className="out-dlg" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={box} onClick={(e) => e.stopPropagation()}>
        <div className="out-head">
          <h3>{title}</h3>
          <button className="out-x" onClick={close} disabled={locked} aria-label="닫기">
            ×
          </button>
        </div>
        <div className="out-body">{children}</div>
        <div className="out-actions">{actions}</div>
        {foot && <p className="out-note dim share-foot">{foot}</p>}
      </div>
    </div>,
    document.querySelector('.mem, .pv, .reader') ?? document.body,
  )
}
