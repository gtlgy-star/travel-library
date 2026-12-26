import type { ReactNode } from 'react'
import { BetaChip, Maker } from './About'
import { BrandMark } from './BrandMark'
import { Mem } from './theme'

/** 브랜드와 안내만 있는 화면 (여는 중, 열 수 없음, 카카오톡 안내). beta: 공유받은 사람이 처음 만나는 화면 */
export function Notice({ title, beta, children }: { title?: string; beta?: boolean; children?: ReactNode }) {
  return (
    <Mem>
      <div className="door">
        {beta && <BetaChip />}
        <BrandMark slogan />
        {title && <h1>{title}</h1>}
        {children}
        {beta && <Maker />}
      </div>
    </Mem>
  )
}

/** 공유 링크를 열 수 없을 때: 까닭과 다음에 할 일 */
export function Failed({ error }: { error: string }) {
  const gone = /공유|없는 파일|Drive 오류 40[34]/.test(error)
  return (
    <Notice title="앨범을 열 수 없습니다">
      <p>
        {gone ? '공유가 끝났거나 주소가 잘못된 링크입니다.' : '인터넷이 끊겼거나 Google이 잠시 연결을 막았습니다.'}
        <br />
        {gone ? '보낸 분에게 새 링크를 부탁해 주세요.' : '잠시 뒤 다시 열어 주세요.'}
      </p>
      <button className="open" onClick={() => location.reload()}>
        다시 열기
      </button>
    </Notice>
  )
}
