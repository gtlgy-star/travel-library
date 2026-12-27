import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { keepFresh } from './fresh'
import { installable } from './install'
import { KakaoGate } from './Kakao'

if (import.meta.env.PROD) {
  keepFresh()
  if (!/^#\/[psb]\//.test(location.hash)) installable() // 공유 링크가 아닐 때만
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <KakaoGate>
      <App />
    </KakaoGate>
  </StrictMode>,
)
