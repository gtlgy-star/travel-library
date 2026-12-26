import { useEffect, useRef, useState } from 'react'
import { SPEEDS, type AutoPlay } from './autoplay'
import { Icon } from './Icons'

const SHOW = 3500

/** 자동 넘김 단추. 누르면 바로 시작하고, 시간을 고르는 막대가 잠깐 나왔다 사라진다 */
export function AutoButton({ auto, className = '' }: { auto: AutoPlay; className?: string }) {
  const [bar, setBar] = useState(false)
  const t = useRef(0)
  const keep = (ms: number) => {
    clearTimeout(t.current)
    if (ms) t.current = window.setTimeout(() => setBar(false), ms)
  }
  useEffect(() => () => clearTimeout(t.current), [])
  const open = bar && auto.on
  return (
    <div className={`auto ${className}${auto.on ? ' on' : ''}${open ? ' open' : ''}`} onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}>
      <button
        className="auto-btn"
        disabled={!auto.on && !auto.able}
        aria-label={auto.on ? '자동 넘김 멈추기' : '자동 넘김 시작'}
        title={auto.on ? '자동 넘김 멈추기' : '자동 넘김'}
        onClick={() => {
          auto.toggle()
          setBar(!auto.on)
          keep(SHOW)
        }}
      >
        {auto.on && (
          <svg className="auto-ring" viewBox="0 0 44 44" aria-hidden="true">
            <circle cx="22" cy="22" r="16.5" />
            <circle cx="22" cy="22" r="16.5" pathLength="1" />
          </svg>
        )}
        <Icon name={auto.on ? 'pause' : 'play'} />
      </button>
      {open && (
        <div className="auto-bar" role="group" aria-label="넘기는 시간" onPointerEnter={(e) => e.pointerType === 'mouse' && keep(0)} onPointerLeave={(e) => e.pointerType === 'mouse' && keep(1200)}>
          {SPEEDS.map(([v, name]) => (
            <button
              key={v}
              className={auto.speed === v ? 'sel' : ''}
              aria-pressed={auto.speed === v}
              onClick={() => {
                auto.setSpeed(v)
                keep(1200)
              }}
            >
              {name}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
