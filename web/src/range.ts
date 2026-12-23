/**
 * 쪽 범위 글자("1-5, 8, 12-15")를 0부터 시작하는 쪽 번호 목록으로 바꾼다.
 * 화면에 보이는 쪽 번호(1부터)를 쓴다. 잘못 적으면 사람이 읽을 수 있는 오류 문장을 던진다.
 */
export function parseRange(text: string, total: number): number[] {
  const norm = text.replace(/[，、;]/g, ',').replace(/[~〜–—]/g, '-').replace(/쪽|p/gi, '').trim()
  if (!norm) throw new Error('쪽 번호를 적어 주세요 (예: 1-5, 8, 12-15)')
  const out = new Set<number>()
  for (const raw of norm.split(',')) {
    const part = raw.trim()
    if (!part) continue
    const m = part.match(/^(\d+)\s*(?:-\s*(\d+))?$/)
    if (!m) throw new Error(`'${part}' 을(를) 알아볼 수 없습니다 (예: 1-5, 8, 12-15)`)
    const a = Number(m[1])
    const b = m[2] ? Number(m[2]) : a
    if (a < 1 || b < 1 || a > total || b > total) throw new Error(`쪽 번호는 1~${total} 사이여야 합니다 ('${part}')`)
    if (a > b) throw new Error(`'${part}': 앞 번호가 뒤 번호보다 큽니다`)
    for (let i = a; i <= b; i++) out.add(i - 1)
  }
  if (!out.size) throw new Error('쪽 번호를 적어 주세요 (예: 1-5, 8, 12-15)')
  return [...out].sort((x, y) => x - y)
}

/** [0,1,2,4,7,8] → "1-3, 5, 8-9" */
export function rangeLabel(idx: number[]): string {
  const parts: string[] = []
  for (let i = 0; i < idx.length; ) {
    let j = i
    while (j + 1 < idx.length && idx[j + 1] === idx[j] + 1) j++
    parts.push(i === j ? `${idx[i] + 1}` : `${idx[i] + 1}-${idx[j] + 1}`)
    i = j + 1
  }
  return parts.join(', ')
}
