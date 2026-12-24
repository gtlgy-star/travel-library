import type { Album, PageInfo } from './types'

/** 확대 화면에서 한 번에 보이는 것: 사진 한 장, 또는 쪽(1~2쪽) 그대로 */
export interface ZoomItem {
  paths: string[]
  caption: string
}
export interface ZoomView {
  items: ZoomItem[]
  start: number
}

const known = (album: Album, pages: number[]): PageInfo[] => {
  const found = pages.map((i) => album.pages[i]).filter(Boolean)
  return found.length ? found : album.pages.slice(-1) // 없는 쪽 주소로 연 경우
}

/** 쪽을 그대로 크게 (작은 글자를 읽을 때, 사진이 없는 쪽) */
export function pageView(album: Album, base: string, pages: number[]): ZoomView {
  const paths = known(album, pages).map((p) => `${base}/${p.file}`)
  return { items: [{ paths, caption: '두 손가락으로 벌리면 더 크게 볼 수 있어요.' }], start: 0 }
}

/** 지금 펼친 쪽의 사진만 한 장씩. from 이 있으면 그 사진부터. 사진이 없는 쪽(표지·지도 등)은 쪽을 그대로 */
export function photoView(album: Album, base: string, pages: number[], from?: string): ZoomView {
  // 보이는 순서: 왼쪽 쪽부터, 위에서 아래로, 왼쪽에서 오른쪽으로. 두 쪽에 걸친 사진은 한 번만
  const files = known(album, pages).flatMap((p) =>
    [...p.slots].sort((a, b) => (Math.abs(a.y - b.y) > 0.08 ? a.y - b.y : a.x - b.x)).map((s) => s.photo),
  )
  const photos = [...new Set(files)]
  if (!photos.length) return pageView(album, base, pages)
  const items = photos.map((file) => {
    const info = album.photos.find((p) => p.file === file)
    const [y, m, d] = (info?.taken_at ?? '').slice(0, 10).split('-').map(Number)
    // 카톡으로 받은 사진 모음은 날짜가 정확하지 않아 적지 않는다
    const day = d && !album.id.endsWith('-collage') ? `${y}년 ${m}월 ${d}일` : ''
    return { paths: [`${base}/${file}`], caption: [day, info?.place].filter(Boolean).join('  ·  ') }
  })
  return { items, start: Math.max(0, from ? photos.indexOf(from) : 0) }
}
