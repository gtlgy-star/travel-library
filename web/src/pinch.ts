export interface Spot {
  x: number
  y: number
}
/** 확대 상태: 가운데를 기준으로 s 배, (x, y) 만큼 옮김 */
export interface View extends Spot {
  s: number
}
export const FLAT: View = { s: 1, x: 0, y: 0 }
export const MAX = 5

/** 두 점의 가운데와 거리 */
export function between(a: Spot, b: Spot) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, dist: Math.hypot(a.x - b.x, a.y - b.y) }
}

/** 손가락 아래의 그림이 손가락을 따라오게: from 에 있던 곳이 to 로 가면서 크기는 s 로 */
export function pinchTo(v: View, s: number, from: Spot, to: Spot): View {
  const k = s / v.s
  return { s, x: to.x - (from.x - v.x) * k, y: to.y - (from.y - v.y) * k }
}

/** 그림이 화면 밖으로 사라지지 않게. 그림 크기 w×h, 화면 W×H, 화면 가운데가 그림 가운데에서 (ox, oy) 떨어져 있을 때 */
export function keepIn(v: View, w: number, h: number, W: number, H: number, ox = 0, oy = 0): View {
  const one = (p: number, size: number, room: number, o: number) => {
    const m = Math.max(0, (size * v.s - room) / 2)
    return Math.min(Math.max(0, o) + m, Math.max(Math.min(0, o) - m, p))
  }
  return { s: v.s, x: one(v.x, w, W, ox), y: one(v.y, h, H, oy) }
}
