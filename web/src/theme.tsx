import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useState, type ReactNode } from 'react'
import './memorium.css'

/** MEMORIUM 테마: 검은(월넛) 서재가 기본, 밝은(원목) 서재는 선택. 고른 테마는 이 기기에 기억한다. */
export type Theme = 'dark' | 'light'
const KEY = 'memorium.theme'
export const BRAND = 'MEMORIDAM'
export const SLOGAN = '당신의 순간, 기억에 담다.'

function saved(): Theme {
  try {
    return localStorage.getItem(KEY) === 'light' ? 'light' : 'dark'
  } catch {
    return 'dark'
  }
}

const Ctx = createContext<{ theme: Theme; toggle: () => void }>({ theme: 'dark', toggle: () => {} })
export const useTheme = () => useContext(Ctx)

/** 새 디자인이 적용되는 범위. 이 안에서만 memorium.css 의 색과 모양이 쓰인다. */
export function Mem({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(saved)
  const toggle = useCallback(() => {
    setTheme((t) => {
      const n = t === 'dark' ? 'light' : 'dark'
      try {
        localStorage.setItem(KEY, n)
      } catch {
        /* 저장을 막은 브라우저: 이번에만 바뀐다 */
      }
      return n
    })
  }, [])
  // 화면 끝을 당겼을 때 보이는 바탕과 휴대폰 주소창 색도 테마에 맞춘다
  useLayoutEffect(() => {
    const html = document.documentElement
    const meta = document.querySelector('meta[name="theme-color"]')
    const before = meta?.getAttribute('content') ?? ''
    html.dataset.mem = theme
    meta?.setAttribute('content', theme === 'dark' ? '#17110e' : '#f4efe7')
    return () => {
      delete html.dataset.mem
      meta?.setAttribute('content', before)
    }
  }, [theme])
  const value = useMemo(() => ({ theme, toggle }), [theme, toggle])
  return (
    <Ctx.Provider value={value}>
      <div className="mem" data-theme={theme}>
        {children}
      </div>
    </Ctx.Provider>
  )
}
