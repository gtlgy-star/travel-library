import { useState } from 'react'
import { autoBundleName, bundleUrl, ShareDialog, type BundleRec, type Shares } from './Share'
import type { AlbumSummary } from './types'

/** 서재 위쪽: 만든 공유 묶음 목록 (켜기/끄기 · 링크 · 고치기 · 지우기) */
export function BundleShelf({
  shares,
  albums,
  onEdit,
}: {
  shares: Shares
  albums: AlbumSummary[]
  onEdit: (b: BundleRec) => void
}) {
  const [dlg, setDlg] = useState<BundleRec | null>(null)
  const list = shares.bundles
  if (!list || list.length === 0) return null
  const titles = (b: BundleRec) =>
    b.folders
      .map((f) => albums.find((a) => shares.folderOf(a) === f)?.title)
      .filter(Boolean)
      .join(' · ')

  return (
    <section className="bundles">
      <h2>공유 묶음</h2>
      <ul>
        {list.map((b) => (
          <li key={b.id} className="bundle-row">
            <div className="bundle-text">
              <strong>{b.name}</strong>
              <span className="dim">
                {b.folders.length}권 · {titles(b) || '앨범 정보를 찾는 중'}
              </span>
            </div>
            <div className="bundle-actions">
              <div className="share-row">
                <button
                  className={`switch${b.on ? ' on' : ''}`}
                  role="switch"
                  aria-checked={b.on}
                  disabled={shares.bundleBusy}
                  onClick={() => shares.setBundleOn(b.id, !b.on).catch(() => {})}
                  title={b.on ? '묶음 공유 끄기 (링크가 바로 막힙니다)' : '묶음 공유 다시 켜기 (같은 링크)'}
                >
                  <span className="knob" />
                </button>
                <span className="share-text">{b.on ? '공유 중' : '꺼짐'}</span>
              </div>
              {b.on && (
                <button className="link-btn" onClick={() => setDlg(b)}>
                  링크
                </button>
              )}
              <button className="link-btn" disabled={shares.bundleBusy} onClick={() => onEdit(b)}>
                고치기
              </button>
              <button
                className="link-btn danger"
                disabled={shares.bundleBusy}
                onClick={() => {
                  if (confirm(`‘${b.name}’ 묶음을 지울까요? 이 링크는 다시 열 수 없게 됩니다.\n(앨범은 지워지지 않습니다)`))
                    shares.deleteBundle(b.id).catch(() => {})
                }}
              >
                지우기
              </button>
            </div>
          </li>
        ))}
      </ul>
      {dlg && (
        <ShareDialog
          message={`${dlg.name} 함께 보기`}
          url={bundleUrl(dlg.id)}
          note={`앨범 ${dlg.folders.length}권을 한꺼번에 볼 수 있는 링크입니다. 받은 사람은 로그인 없이 넘겨 보고, PDF 저장·인쇄도 할 수 있습니다.`}
          foot="묶음을 고쳐도 같은 링크입니다. 끄면 바로 막히고, 다시 켜면 같은 링크가 열립니다."
          onClose={() => setDlg(null)}
        />
      )}
    </section>
  )
}

/** 앨범을 고르는 동안 화면 아래에 붙는 막대 + 이름 정하기 창 */
export function PickBar({
  shares,
  picked,
  editing,
  onCancel,
  onDone,
}: {
  shares: Shares
  picked: AlbumSummary[]
  editing: BundleRec | null
  onCancel: () => void
  onDone: () => void
}) {
  const [naming, setNaming] = useState(false)
  const [name, setName] = useState(editing?.name ?? '')
  const [nameTouched, setNameTouched] = useState(!!editing)
  const [url, setUrl] = useState<string | null>(null)

  // 이름을 직접 고치기 전까지는 고른 앨범에 맞춰 자동으로
  const shownName = nameTouched ? name : picked.length ? autoBundleName(picked) : ''

  const save = async () => {
    try {
      const u = await shares.saveBundle(editing?.id ?? null, shownName.trim() || autoBundleName(picked), picked)
      setNaming(false)
      if (editing) onDone()
      else setUrl(u)
    } catch {
      /* 오류 문장은 shares.error */
    }
  }

  return (
    <>
      <div className="pick-bar" role="region" aria-label="묶음 만들기">
        <span>
          {editing ? `‘${editing.name}’ 고치는 중 · ` : ''}
          <strong>{picked.length}권</strong> 골랐어요
        </span>
        <div className="pick-actions">
          <button className="btn ghost" onClick={onCancel}>
            취소
          </button>
          <button className="btn primary" disabled={picked.length < 1} onClick={() => setNaming(true)}>
            다음
          </button>
        </div>
      </div>

      {naming && (
        <div className="out-backdrop" onClick={() => !shares.bundleBusy && setNaming(false)}>
          <div className="out-dlg" role="dialog" aria-label="묶음 이름" onClick={(e) => e.stopPropagation()}>
            <div className="out-head">
              <h3>{editing ? '묶음 고치기' : '공유 묶음 만들기'}</h3>
              <button className="out-x" onClick={() => setNaming(false)} aria-label="닫기">
                ×
              </button>
            </div>
            <div className="out-body">
              <label className="out-label" htmlFor="bundle-name">
                묶음 이름
              </label>
              <input
                id="bundle-name"
                className="out-input"
                value={shownName}
                maxLength={60}
                onChange={(e) => {
                  setNameTouched(true)
                  setName(e.target.value)
                }}
              />
              <p className="out-note dim">받는 사람에게 ‘{shownName || '…'} 함께 보기’로 보입니다.</p>
              <ul className="pick-list">
                {[...picked]
                  .sort((a, b) => a.start.localeCompare(b.start))
                  .map((a) => (
                    <li key={a.id}>
                      {a.start.slice(0, 4)} {a.title}
                    </li>
                  ))}
              </ul>
              {shares.error && <p className="error">{shares.error}</p>}
            </div>
            <div className="out-actions">
              <button className="btn ghost" disabled={shares.bundleBusy} onClick={() => setNaming(false)}>
                다시 고르기
              </button>
              <button className="btn primary" disabled={shares.bundleBusy} onClick={save}>
                {shares.bundleBusy ? '저장하는 중…' : editing ? '저장' : '링크 만들기'}
              </button>
            </div>
          </div>
        </div>
      )}

      {url && (
        <ShareDialog
          message={`${shownName} 함께 보기`}
          url={url}
          note={`앨범 ${picked.length}권을 한꺼번에 볼 수 있는 링크입니다. 받은 사람은 로그인 없이 넘겨 보고, PDF 저장·인쇄도 할 수 있습니다.`}
          foot="묶음을 고쳐도 같은 링크입니다. 서재 위쪽 ‘공유 묶음’에서 끄면 바로 막힙니다."
          onClose={() => {
            setUrl(null)
            onDone()
          }}
        />
      )}
    </>
  )
}
