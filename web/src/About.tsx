import { useEffect } from 'react'
import { Icon } from './Icons'
import { ThemeButton } from './Library'
import { BrandMark } from './BrandMark'
import { Opinion } from './Opinion'
import { Mem, SLOGAN } from './theme'

/**
 * 아직 만들고 있는 서비스임을 알리는 표시 (2026-12-26 사용자 결정).
 * 정식으로 내놓을 때는 BETA 를 false 로: 'BETA' 알약과 '개발 중' 문장이 모두 사라지고 만든 사람 이름만 남는다.
 */
const BETA = true
const MAKER = '이건영'
export const STORY = '#/story'

export function BetaChip({ short }: { short?: boolean }) {
  return BETA ? <span className="beta">{short ? '개발 중 · BETA' : '개발 중인 서비스 · BETA'}</span> : null
}

/** 화면 맨 아래의 만든 사람 */
export function Maker({ brief }: { /** 자리가 좁은 화면: 이름과 이야기만 */ brief?: boolean }) {
  return (
    <div className="maker">
      {BETA && !brief && (
        <p>
          소중한 순간이 오래도록 기억될 수 있도록,
          <br />
          메모리담을 만들어 가고 있습니다.
        </p>
      )}
      <p className="by">
        Designed &amp; Developed by <b>{MAKER}</b>
      </p>
      <a href={STORY}>메모리담 이야기</a>
    </div>
  )
}

/** 메모리담 이야기(#/story): 로그인 없이 누구나 본다. 글은 사용자가 쓴 그대로 (2026-12-26). 끝에서 의견을 받는다 */
export function Story() {
  useEffect(() => {
    document.title = '메모리담 이야기 — MEMORIDAM'
    scrollTo(0, 0)
  }, [])
  return (
    <Mem>
      <div className="mem-wrap story">
        <header className="head">
          <span className="brand">
            <BrandMark slogan />
          </span>
          <div className="acts">
            <ThemeButton />
          </div>
        </header>
        <main>
          <button className="story-back" onClick={() => (history.length > 1 ? history.back() : (location.hash = '#/'))}>
            <Icon name="back" />
            돌아가기
          </button>
          <BetaChip />
          <h1>메모리담 이야기</h1>
          <p>여행을 다녀오면 수많은 사진이 휴대폰에 남지만, 그 순간들을 다시 꺼내 보는 일은 생각보다 많지 않습니다.</p>
          <p>메모리담은 소중한 순간들이 잊히지 않도록, 사진 속 이야기를 한 권의 사진책과 영상으로 담아내기 위해 만들어 가고 있는 서비스입니다.</p>

          <h2>지금 만나볼 수 있는 기능</h2>
          <ul>
            <li>여행 사진책, 영상, 쇼츠 자동 제작</li>
            <li>책처럼 넘기며 감상하는 디지털 서재</li>
            <li>비밀번호를 활용한 앨범 공유</li>
            <li>사진책 PDF 저장 및 인쇄</li>
          </ul>

          <h2>앞으로의 이야기</h2>
          <ul>
            <li>사진책 및 영상 제작 기술 고도화</li>
            <li>유튜브 자동 연동</li>
            <li>모바일 앱 개발 및 서비스 확장</li>
          </ul>

          <p className="story-end">{SLOGAN}</p>

          <Opinion />
        </main>
        <footer className="maker">
          <p className="by">
            Designed &amp; Developed by <b>{MAKER}</b>
          </p>
        </footer>
      </div>
    </Mem>
  )
}
