/**
 * 내 서재를 휴대폰에 앱처럼 설치할 수 있게 한다 (PWA). 내 서재에서만 부른다.
 * 공유 링크에는 넣지 않는다: 받은 사람이 '홈 화면에 추가'하면 서재 로그인이 아니라 보던 앨범이 열려야 한다.
 * 오프라인 저장은 하지 않는다 (사진·로그인 정보도 저장하지 않음).
 */
export function installable() {
  const add = (tag: 'link' | 'meta', attrs: Record<string, string>) => {
    const e = document.createElement(tag)
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v)
    document.head.append(e)
  }
  const base = import.meta.env.BASE_URL
  add('link', { rel: 'manifest', href: `${base}manifest.webmanifest` })
  add('link', { rel: 'apple-touch-icon', href: `${base}apple-touch-icon.png` })
  add('meta', { name: 'apple-mobile-web-app-capable', content: 'yes' })
  add('meta', { name: 'apple-mobile-web-app-title', content: '메모리담' })
  add('meta', { name: 'apple-mobile-web-app-status-bar-style', content: 'black' })
  // 영상 전용 서비스 워커를 미리 등록해 둔다. 못 해도 영상은 전체를 받아 재생한다 (video.ts)
  if ('serviceWorker' in navigator) navigator.serviceWorker.register(`${base}sw.js`).catch(() => {})
}
