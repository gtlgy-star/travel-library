import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { keepFresh } from './fresh'
import { KakaoGate } from './Kakao'

if (import.meta.env.PROD) keepFresh()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <KakaoGate>
      <App />
    </KakaoGate>
  </StrictMode>,
)
