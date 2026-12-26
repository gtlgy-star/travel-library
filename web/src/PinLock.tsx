import { useEffect, useRef, useState, type CSSProperties } from 'react'
import dark from './brand/lock.webp'
import lit from './brand/lock-lit.webp'
import film from './brand/lock-open.webp'

// 고리가 올라와 오른쪽 다리를 축으로 돌아가는 44장면 (가로 8장씩). 입체로 계산해 그린 그림: engine/tools/lock3d
const W = 480
const H = 394
const N = 44
const COLS = 8
const TURN = 1150 // 고리가 다 돌아가는 때까지 (ms)

/** 로고의 금 조각을 닮은 조각들: 어디로(x, y), 크기, 도는 각도, 늦게 뜨는 정도(ms) */
const BITS = [
  [-96, -150, 9, 200, 60], [-58, -214, 6, -160, 0], [-30, -168, 5, 240, 120], [8, -236, 8, 130, 40], [44, -186, 6, -220, 90], [86, -224, 10, 170, 20],
  [120, -140, 6, -140, 130], [-132, -84, 6, 260, 100], [142, -72, 5, 190, 60], [-74, -112, 4, -240, 170], [66, -120, 4, 220, 180], [-14, -286, 5, 150, 90],
  [104, -282, 5, -180, 70], [-112, -262, 7, 160, 110], [24, -134, 4, -200, 30], [-160, -176, 4, 210, 140],
]

/** 금빛 자물쇠. 숫자를 넣을수록 구멍이 밝아지고(level 0~1), 맞으면 채비한 뒤(ready) 열린다(open). 시간은 memorium.css 의 .unlock 과 맞춘다 */
export function PinLock({ bad, level, ready, open }: { bad: boolean; level: number; ready: boolean; open: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const sheet = useRef<ImageBitmap | null>(null)
  const [moving, setMoving] = useState(false)

  // 숫자를 넣는 동안 미리 받아 둔다. 못 받았으면 고리는 그대로이고 빛만 번진다
  useEffect(() => {
    let live = true
    fetch(film)
      .then((r) => r.blob())
      .then((b) => createImageBitmap(b))
      .then((b) => {
        if (!live) return b.close()
        sheet.current = b
        canvas.current?.getContext('2d')?.drawImage(b, 0, 0, W, H, 0, 0, W, H) // 그림을 그래픽 장치에 미리 올린다
      })
      .catch(() => {})
    return () => {
      live = false
      sheet.current?.close()
      sheet.current = null
    }
  }, [])

  useEffect(() => {
    const c = canvas.current
    const g = c?.getContext('2d')
    if (!open || !c || !g) return
    const clock = c.animate([{ opacity: 1 }, { opacity: 1 }], { duration: TURN, fill: 'both' })
    let last = -1
    let id = 0
    const draw = () => {
      const t = Number(clock.currentTime ?? 0)
      const i = Math.min(N - 1, Math.floor((t / TURN) * N))
      if (sheet.current && i !== last) {
        g.clearRect(0, 0, W, H)
        g.drawImage(sheet.current, (i % COLS) * W, Math.floor(i / COLS) * H, W, H, 0, 0, W, H)
        if (last < 0) setMoving(true)
        last = i
      }
      if (t < TURN || last < 0) id = requestAnimationFrame(draw)
    }
    id = requestAnimationFrame(draw)
    return () => {
      cancelAnimationFrame(id)
      clock.cancel()
    }
  }, [open])

  return (
    <span className={`lock${bad ? ' wrong' : ''}${moving ? ' moving' : ''}`} style={{ '--lit': Math.min(1, level) } as CSSProperties} aria-hidden="true">
      <span className="lock-rays" />
      <span className="lock-light" />
      <span className="lock-body">
        <img src={dark} alt="" draggable={false} />
        <img className="lit" src={lit} alt="" draggable={false} />
        <canvas ref={canvas} width={W} height={H} />
      </span>
      <span className="lock-key" />
      {ready &&
        BITS.map(([x, y, s, r, d], i) => (
          <i key={i} style={{ '--x': `${x}px`, '--y': `${y}px`, '--r': `${r}deg`, width: s, height: s, animationDelay: `${420 + d}ms` } as CSSProperties} />
        ))}
    </span>
  )
}

/** 숫자 네 칸. 진짜 입력칸은 투명하게 위를 덮어, 어디를 눌러도 숫자를 넣을 수 있다 */
export function PinCells({ id, value, onChange, invalid, done }: { id: string; value: string; onChange: (v: string) => void; invalid: boolean; done: boolean }) {
  return (
    <div className={`cells${invalid ? ' bad' : ''}${done ? ' done' : ''}`}>
      {[0, 1, 2, 3].map((i) => (
        <span key={i} className={i < value.length ? 'has' : i === value.length ? 'now' : ''} aria-hidden="true">
          <b>{value[i]}</b>
        </span>
      ))}
      <input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        aria-label="비밀번호 숫자 4자리"
        aria-invalid={invalid}
        autoFocus
        readOnly={done}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 4))}
      />
    </div>
  )
}
