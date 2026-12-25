import mark from './brand/mark.webp'
import { BRAND, SLOGAN } from './theme'

/**
 * 브랜드 표시. 글자로 된 것은 두 가지만 쓴다. 그림 로고는 아래 Logo.
 *  - 슬로건 결합형(slogan): 처음 만나는 화면 (서재 머리, 로그인, 공유 묶음, 안내 화면)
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

/** 공식 로고 그림. 사용자 결정(2026-12-25): 앨범을 펼치기 전 첫 화면에만 쓴다 (카톡 카드 public/og.jpg 와 함께) */
export function Logo() {
  return (
    <span className="logo">
      <img src={mark} alt="" draggable={false} />
      <span className="logo-name" role="img" aria-label={BRAND} />
      <span className="logo-slogan">{SLOGAN}</span>
    </span>
  )
}
