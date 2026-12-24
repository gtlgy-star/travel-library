import { BRAND, SLOGAN } from './theme'

/**
 * 브랜드 표시. 두 가지만 쓴다.
 *  - 슬로건 결합형(slogan): 처음 만나는 화면 (서재 머리, 로그인, 펼치기 전 장면, 공유 묶음, 안내 화면)
 *  - 단독형: 앨범을 보는 화면처럼 자리가 좁거나 앨범이 주인공인 곳
 */
export function BrandMark({ slogan }: { slogan?: boolean }) {
  return (
    <span className="bm">
      <span className="bm-name">{BRAND}</span>
      {slogan && <span className="bm-slogan">{SLOGAN}</span>}
    </span>
  )
}
