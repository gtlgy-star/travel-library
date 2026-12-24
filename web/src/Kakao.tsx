import { useEffect, useState, type ReactNode } from 'react'
import { Notice } from './Notice'

const KEY = 'memorium.stay'
const inKakao = /KAKAOTALK/i.test(navigator.userAgent)
let tried = false

function openOutside() {
  location.href = `kakaotalk://web/openExternal?url=${encodeURIComponent(location.href)}`
}

/**
 * 카카오톡 안에서 열면 휴대폰의 기본 브라우저로 다시 연다 (카카오톡 안에서는 주소창 없는 전체 화면을 장담할 수 없다).
 * 넘어가지 않을 때를 위해 버튼을 함께 두고, '여기서 그냥 보기'를 고르면 그 창에서는 다시 묻지 않는다.
 */
export function KakaoGate({ children }: { children: ReactNode }) {
  const [here, setHere] = useState(() => !inKakao || sessionStorage.getItem(KEY) === '1')
  useEffect(() => {
    if (here || tried) return
    tried = true
    openOutside()
  }, [here])
  if (here) return children
  return (
    <Notice title="브라우저에서 앨범을 여는 중입니다">
      <p>저절로 열리지 않으면 아래 버튼을 눌러 주세요.</p>
      <button className="open" onClick={openOutside}>
        브라우저로 열기
      </button>
      <button
        className="ib"
        onClick={() => {
          sessionStorage.setItem(KEY, '1')
          setHere(true)
        }}
      >
        여기서 그냥 보기
      </button>
    </Notice>
  )
}
