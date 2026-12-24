import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { KakaoGate } from './Kakao'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <KakaoGate>
      <App />
    </KakaoGate>
  </StrictMode>,
)
