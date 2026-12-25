import type { Album } from './types'

/**
 * 앨범 배경음악. 앨범과 곡을 낭만·설렘 두 갈래로 나눈다: 여러 사람이 나오는 앨범은 설렘, 한두 사람이 나오는 앨범은 낭만.
 * 곡 파일은 src/music/<갈래>-<번호>.mp3 (romance 낭만, bright 설렘, both 둘 다) 로 넣으면 저절로 쓰인다.
 * 하나도 없으면 음악 기능이 아예 보이지 않는다.
 */
const SALT = 11

/** 정해 둔 곡: 앨범 id 를 섞은 값 → 곡. 여기 있는 앨범은 곡을 더하거나 빼도 바뀌지 않는다 (공개 저장소라 앨범 id 는 적지 않는다) */
const PICKED: Record<number, string> = {
  // 설렘
  4014407601: 'both-23',
  3069830278: 'both-39',
  1008620885: 'bright-47',
  2930349076: 'bright-74',
  2254322013: 'both-29',
  1214327659: 'bright-76',
  1855456435: 'bright-21',
  // 낭만
  389501347: 'romance-01',
  2663298630: 'both-45',
  3670503063: 'romance-81',
  144242444: 'romance-52',
  2766147185: 'romance-03',
}

const FILES = import.meta.glob<string>('./music/*.mp3', { query: '?url', import: 'default', eager: true })

/** 앨범 id 를 고르게 섞은 값 */
export function keyOf(id: string): number {
  let h = SALT
  for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0
  return (h ^ (h >>> 15)) >>> 0
}

/** 앨범마다 딱 한 곡. 정해 둔 곡이 없으면 갈래에 맞는 곡 가운데 하나. 갈래를 모르는 앨범은 둘 다에 어울리는 곡에서 고른다 */
export function trackOf(a: Pick<Album, 'id' | 'mood'>): string | null {
  const key = keyOf(a.id)
  const picked = FILES[`./music/${PICKED[key]}.mp3`]
  if (picked) return picked
  const all = Object.keys(FILES).sort()
  const fit = all.filter((f) => f.startsWith('./music/both-') || (a.mood && f.startsWith(`./music/${a.mood}-`)))
  const from = fit.length ? fit : all
  return from.length ? FILES[from[key % from.length]] : null
}
