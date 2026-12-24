import type { Album } from './types'

/**
 * 앨범 배경음악. 곡 파일은 src/music/<테마>-<번호>.mp3 로 넣으면 저절로 쓰인다 (없으면 음악 기능이 아예 보이지 않는다).
 */
export const THEMES = {
  feel: '감성',
  travel: '여행',
  nature: '자연',
  family: '가족',
  cinema: '시네마틱',
  city: '도시',
  romance: '낭만',
  bright: '설렘',
  calm: '고요',
} as const
export type Theme = keyof typeof THEMES

const SALT = 11

/** 정해 둔 곡: 앨범 id 를 섞은 값 → 곡. 여기 있는 앨범은 곡을 더하거나 빼도 바뀌지 않는다 (공개 저장소라 앨범 id 는 적지 않는다) */
const PICKED: Record<number, string> = {
  4014407601: 'city-3',
  389501347: 'bright-3',
  3069830278: 'feel-5',
  2663298630: 'family-4',
  1008620885: 'city-2',
  2930349076: 'family-1',
  2254322013: 'travel-3',
  1214327659: 'cinema-1',
  3670503063: 'nature-7',
  1855456435: 'city-1',
  144242444: 'bright-4',
  2766147185: 'feel-3',
}

const FILES = import.meta.glob<string>('./music/*.mp3', { query: '?url', import: 'default', eager: true })

/** 비슷한 느낌끼리 묶은 짝: 이 테마의 앨범은 짝 테마의 곡도 후보가 된다 */
const PARTNERS: Record<Theme, [Theme, Theme]> = {
  feel: ['calm', 'romance'],
  travel: ['bright', 'nature'],
  nature: ['calm', 'travel'],
  family: ['bright', 'travel'],
  cinema: ['nature', 'travel'],
  city: ['romance', 'bright'],
  romance: ['city', 'feel'],
  bright: ['family', 'travel'],
  calm: ['feel', 'nature'],
}

/** 엔진이 사진 내용(사람·바다·숲·야경·계절…)을 보고 매긴 디자인 점수 → 음악 테마 */
const SEEN: Record<string, Theme> = {
  sea: 'nature',
  nature: 'nature',
  city: 'city',
  family: 'family',
  winter: 'calm',
  night: 'calm',
  autumn: 'feel',
  spring: 'bright',
}

/** 제목과 지역의 낱말이 보태는 점수 */
const WORDS: [Theme, number, RegExp][] = [
  ['romance', 1.2, /파리|프랑스|로마|피렌체|베네치아|이탈리아|스위스|프라하|부다페스트|바르셀로나|유럽|신혼|데이트/],
  ['nature', 0.4, /제주|강릉|속초|양양|동해|바다|해변|섬|숲|산책|꽃|니치난|가고시마|발리|하와이|오키나와/],
  ['city', 0.4, /서울|부산|오사카|도쿄|교토|후쿠오카|타이베이|홍콩|싱가포르|방콕|뉴욕|런던|카페|맛집/],
  ['family', 0.8, /가족|돌잔치|생일|아이|엄마|아빠/],
  ['bright', 0.8, /축제|소풍|나들이|친구|놀이공원/],
]

type Mood = Pick<Album, 'id' | 'title' | 'regions' | 'start' | 'stats' | 'design'>

/** 앨범의 중심 느낌: 사진 내용 + 제목·지역 + 기간·계절 */
export function themeOf(a: Mood): Theme {
  const sum = Object.fromEntries(Object.keys(THEMES).map((k) => [k, 0])) as Record<Theme, number>
  for (const [k, v] of Object.entries(a.design?.scores ?? {})) if (SEEN[k]) sum[SEEN[k]] = Math.max(sum[SEEN[k]], v)
  const words = [a.title, ...a.regions].join(' ')
  for (const [theme, n, re] of WORDS) if (re.test(words)) sum[theme] += n
  const month = Number(a.start.slice(5, 7))
  if (a.id.endsWith('-collage')) sum.feel += 0.8 // 카톡 등으로 모은 옛 사진
  if (month === 12 || month <= 2) sum.calm += 0.2
  if (a.stats.days >= 5) sum.cinema += 0.9
  if (a.stats.days <= 1) sum.bright += 0.6
  sum.travel += 0.5
  return (Object.keys(sum) as Theme[]).reduce((m, k) => (sum[k] > sum[m] ? k : m))
}

/** 후보: 중심 테마의 곡(두 번 넣어 더 잘 뽑히게)과 짝 테마의 곡 */
function choices(theme: Theme): string[] {
  const all = Object.keys(FILES).sort()
  const of = (t: Theme) => all.filter((f) => f.startsWith(`./music/${t}-`))
  const mine = of(theme)
  const pool = [...mine, ...mine, ...PARTNERS[theme].flatMap(of)]
  return pool.length ? pool : all
}

/** 앨범 id 를 고르게 섞은 값 */
export function keyOf(id: string): number {
  let h = SALT
  for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0
  return (h ^ (h >>> 15)) >>> 0
}

/** 앨범마다 딱 한 곡. 정해 둔 곡이 있으면 그 곡, 없으면 느낌에 맞는 후보 가운데 하나. 같은 앨범은 언제 열어도 같은 곡이다 */
export function trackOf(a: Mood): string | null {
  const key = keyOf(a.id)
  const picked = FILES[`./music/${PICKED[key]}.mp3`]
  if (picked) return picked
  const from = choices(themeOf(a))
  return from.length ? FILES[from[key % from.length]] : null
}
