import { useEffect, useState } from 'react'
import { Icon } from './Icons'
import { ThemeButton } from './Library'
import { BrandMark } from './BrandMark'
import { Mem } from './theme'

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
      {BETA && !brief && <p>메모리담은 소중한 순간을 자동으로 기록하기 위해 직접 개발 중인 서비스입니다.</p>}
      <p className="by">
        Designed &amp; Developed by <b>{MAKER}</b>
      </p>
      <a href={STORY}>메모리담 이야기</a>
    </div>
  )
}

/** 메모리담 이야기(#/story): 로그인 없이 누구나 본다. 앨범이나 가족 이야기는 넣지 않는다 */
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
          <p>
            여행 사진은 휴대폰에 쌓이기만 하고, 다시 꺼내 보는 일은 드뭅니다. 메모리담은 그 사진을 저절로 한 권의 앨범으로 엮어, 언제든 다시 펼쳐 볼 수 있게 하려고
            만들고 있습니다.
          </p>

          <h2>지금 할 수 있는 것</h2>
          <ul>
            <li>여행 사진을 골라 사진책으로 자동으로 만들기</li>
            <li>책장에서 앨범을 꺼내 책처럼 넘겨 보기</li>
            <li>비밀번호가 있는 링크로 함께 보기</li>
            <li>PDF로 저장하고 인쇄하기</li>
            <li>앨범에 딸린 여행 영상과 쇼츠 보기</li>
          </ul>

          {BETA && (
            <>
              <h2>만들고 있는 것</h2>
              <ul>
                <li>여행 영상과 쇼츠를 앨범과 함께 자동으로 만들기</li>
                <li>휴대폰 앱</li>
              </ul>

              <h2>앞으로</h2>
              <p>누구나 자기 휴대폰의 사진으로 앨범을 만들 수 있게 하는 것이 목표입니다. 아직 앱 스토어에 나오지 않았고, 가입도 받지 않습니다.</p>
            </>
          )}

          <Opinion />
        </main>
        <footer className="maker">
          <p className="by">
            Designed &amp; Developed by <b>{MAKER}</b>
          </p>
          {BETA && <p>BETA · 2026</p>}
        </footer>
      </div>
    </Mem>
  )
}

/** 의견: 받는 서버가 없으므로 글을 복사하거나 카톡 등으로 앨범을 보내 준 사람에게 보낸다 */
function Opinion() {
  const [text, setText] = useState('')
  const [done, setDone] = useState<'' | 'ok' | 'fail'>('')
  const body = `메모리담 의견\n${text.trim()}`
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(body)
      setDone('ok')
    } catch {
      setDone('fail')
    }
  }
  return (
    <>
      <h2 id="opinion-title">의견 보내기</h2>
      <p>좋았던 점이나 불편했던 점을 적어, 앨범을 보내 준 분에게 전해 주세요. 적은 글은 이 사이트에 저장되지 않습니다.</p>
      <textarea
        aria-labelledby="opinion-title"
        rows={4}
        value={text}
        placeholder="예: 글자가 조금 더 컸으면 좋겠어요"
        onChange={(e) => {
          setText(e.target.value)
          setDone('')
        }}
      />
      <div className="story-send">
        {typeof navigator.share === 'function' && (
          <button className="btn primary" disabled={!text.trim()} onClick={() => navigator.share({ text: body }).catch(() => {})}>
            카톡 등으로 보내기
          </button>
        )}
        <button className="btn ghost" disabled={!text.trim()} onClick={copy}>
          {done === 'ok' ? '복사했어요 ✓' : '글 복사'}
        </button>
      </div>
      {done === 'fail' && <p role="alert">복사하지 못했어요. 글을 길게 눌러 직접 복사해 주세요.</p>}
    </>
  )
}
