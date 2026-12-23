/**
 * 쪽 범위 글자("0-5, 8, 12-15")를 쪽 번호 목록으로 바꾼다.
 * 번호는 앨범 쪽 아래에 찍힌 번호와 같다: 표지 0, 그다음 1, 2, 3 … 마지막(뒤표지) total-1.
 * "표지", "뒤표지" 라고 적어도 된다. 잘못 적으면 사람이 읽을 수 있는 오류 문장을 던진다.
 */
export function parseRange(text: string, total: number): number[] {
  const last = total - 1
  const norm = text
    .replace(/[，、;]/g, ',')
    .replace(/[~〜–—]/g, '-')
    .replace(/뒤\s*표지/g, String(last))
    .replace(/앞?\s*표지/g, '0')
    .replace(/쪽|p/gi, '')
    .trim()
  if (!norm) throw new Error('쪽 번호를 적어 주세요 (예: 1-5, 8, 12-15)')
  const out = new Set<number>()
  for (const raw of norm.split(',')) {
    const part = raw.trim()
    if (!part) continue
    const m = part.match(/^(\d+)\s*(?:-\s*(\d+))?$/)
    if (!m) throw new Error(`'${part}' 을(를) 알아볼 수 없습니다 (예: 1-5, 8, 12-15)`)
    const a = Number(m[1])
    const b = m[2] ? Number(m[2]) : a
    if (a > last || b > last) throw new Error(`쪽 번호는 0(표지)~${last} 사이여야 합니다 ('${part}')`)
    if (a > b) throw new Error(`'${part}': 앞 번호가 뒤 번호보다 큽니다`)
    for (let i = a; i <= b; i++) out.add(i)
  }
  if (!out.size) throw new Error('쪽 번호를 적어 주세요 (예: 1-5, 8, 12-15)')
  return [...out].sort((x, y) => x - y)
}

/** [0,1,2,4,7,8] → "0-2, 4, 7-8" (쪽 아래 번호 그대로) */
export function rangeLabel(idx: number[]): string {
  const parts: string[] = []
  for (let i = 0; i < idx.length; ) {
    let j = i
    while (j + 1 < idx.length && idx[j + 1] === idx[j] + 1) j++
    parts.push(i === j ? `${idx[i]}` : `${idx[i]}-${idx[j]}`)
    i = j + 1
  }
  return parts.join(', ')
}

/** 화면에 보일 쪽 이름: [0] → "표지", [5,6] → "5–6쪽" */
export function pagesName(idx: number[], total: number): string {
  if (!idx.length) return ''
  const one = (i: number) => (i === 0 ? '표지' : i === total - 1 ? '뒤표지' : `${i}`)
  if (idx.length === 1) return idx[0] === 0 || idx[0] === total - 1 ? one(idx[0]) : `${idx[0]}쪽`
  return `${idx[0]}–${idx[idx.length - 1]}쪽`
}
