import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { pagesName, parseRange, rangeLabel } from './range'
import type { Source } from './sources'
import type { Album } from './types'

/**
 * PDF 저장·인쇄 창.
 *  - PDF : 전체는 엔진이 만든 album.pdf 그대로, 일부는 album.pdf 에서 해당 쪽만 잘라 붙인다 (다시 압축하지 않아 화질 그대로).
 *  - 인쇄 : 앨범 쪽만 담은 인쇄용 화면을 만들고 브라우저 인쇄를 연다. 쪽 비율을 지킨 채 용지 안에 맞춘다 (자르거나 늘리지 않음).
 */

type Mode = 'pdf' | 'print'
type Scope = 'all' | 'view' | 'custom'
type Paper = 'A4' | 'A3'
type Orient = 'portrait' | 'landscape'

const PAPER: Record<Paper, [number, number]> = { A4: [210, 297], A3: [297, 420] } // mm (세로 기준)
const MARGIN = 8 // mm
const GAP = 6 // mm (한 장에 2쪽일 때 사이)
const PREVIEW_MAX = 8

interface Layout {
  w: number // 인쇄 영역 (mm)
  h: number
  dir: 'row' | 'column'
  imgW: number
  imgH: number
}

function layoutFor(paper: Paper, orient: Orient, per: 1 | 2, pw: number, ph: number): Layout {
  const [a, b] = PAPER[paper]
  const [pwMm, phMm] = orient === 'portrait' ? [a, b] : [b, a]
  const w = pwMm - MARGIN * 2
  const h = phMm - MARGIN * 2 - 0.6 // 반올림 때문에 빈 장이 생기지 않게 조금 덜
  const dir = w > h ? 'row' : 'column'
  const cw = per === 2 && dir === 'row' ? (w - GAP) / 2 : w
  const ch = per === 2 && dir === 'column' ? (h - GAP) / 2 : h
  const f = Math.min(cw / pw, ch / ph)
  return { w, h, dir, imgW: pw * f, imgH: ph * f }
}

function chunk<T>(xs: T[], n: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n))
  return out
}

function saveBlobUrl(url: string, name: string | null) {
  const a = document.createElement('a')
  a.href = url
  a.rel = 'noopener'
  if (name) a.download = name
  else a.target = '_blank'
  document.body.appendChild(a)
  a.click()
  a.remove()
}

function safeName(s: string) {
  return s.replace(/[\\/:*?"<>|]/g, '_').trim()
}

/** 이미지 하나 (Source 에서 비동기로 받아 옴) */
function PageImg({ source, path, style }: { source: Source; path: string; style: React.CSSProperties }) {
  const [src, setSrc] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    source.image(path).then((u) => live && setSrc(u)).catch(() => {})
    return () => {
      live = false
    }
  }, [source, path])
  return src ? <img src={src} alt="" style={style} /> : <div className="out-ph" style={style} />
}

export function OutputDialog({
  mode,
  source,
  album,
  base,
  visible,
  onClose,
}: {
  mode: Mode
  source: Source
  album: Album
  base: string
  visible: number[]
  onClose: () => void
}) {
  const total = album.pages.length
  const [scope, setScope] = useState<Scope>('all')
  const [text, setText] = useState('')
  const [paper, setPaper] = useState<Paper>('A4')
  const [orient, setOrient] = useState<Orient>('portrait')
  const [per, setPer] = useState<1 | 2>(1)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [printing, setPrinting] = useState<{ urls: string[]; idx: number[] } | null>(null)

  const parsed = useMemo((): { idx: number[] | null; err: string | null } => {
    if (scope === 'all') return { idx: album.pages.map((_, i) => i), err: null }
    if (scope === 'view') return { idx: visible, err: null }
    if (!text.trim()) return { idx: null, err: null }
    try {
      return { idx: parseRange(text, total), err: null }
    } catch (e) {
      return { idx: null, err: (e as Error).message }
    }
  }, [scope, text, visible, album, total])

  const lay = useMemo(() => layoutFor(paper, orient, per, album.page_width, album.page_height), [paper, orient, per, album])

  useEffect(() => {
    const on = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose()
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [busy, onClose])

  // 인쇄가 끝나면 인쇄용 화면을 치운다
  useEffect(() => {
    const done = () => setPrinting(null)
    window.addEventListener('afterprint', done)
    return () => window.removeEventListener('afterprint', done)
  }, [])

  const viewLabel = pagesName(visible, total)

  const savePdf = async (idx: number[]) => {
    if (!album.pdf) throw new Error('이 앨범에는 PDF 가 없습니다')
    const path = `${base}/${album.pdf}`
    const title = safeName(album.title)
    if (idx.length === total) {
      setBusy('PDF 받는 중…')
      const url = await source.download(path)
      saveBlobUrl(url, source.kind === 'drive' ? `${title}.pdf` : null)
      return
    }
    setBusy('PDF 받는 중…')
    const [{ PDFDocument }, bytes] = await Promise.all([import('pdf-lib'), source.bytes(path)])
    setBusy('쪽 고르는 중…')
    const src = await PDFDocument.load(bytes)
    if (src.getPageCount() !== total) throw new Error('PDF 쪽 수가 앨범과 달라 자를 수 없습니다')
    const out = await PDFDocument.create()
    out.setTitle(`${album.title} (${rangeLabel(idx)}쪽)`)
    for (const p of await out.copyPages(src, idx)) out.addPage(p)
    const blob = new Blob([(await out.save()) as BlobPart], { type: 'application/pdf' })
    const url = URL.createObjectURL(blob)
    saveBlobUrl(url, `${title} (${rangeLabel(idx).replace(/\s/g, '')}쪽).pdf`)
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }

  const print = async (idx: number[]) => {
    let n = 0
    setBusy(`인쇄 준비 중… 0 / ${idx.length}`)
    const urls = await Promise.all(
      idx.map((i) =>
        source.image(`${base}/${album.pages[i].file}`).then(async (u) => {
          const im = new Image()
          im.src = u
          await im.decode().catch(() => {})
          setBusy(`인쇄 준비 중… ${++n} / ${idx.length}`)
          return u
        }),
      ),
    )
    setPrinting({ urls, idx })
    // 인쇄용 화면이 그려진 다음에 인쇄 창을 연다
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    window.print()
  }

  const run = async () => {
    if (!parsed.idx) {
      setError(parsed.err || '쪽 번호를 적어 주세요 (예: 1-5, 8, 12-15)')
      return
    }
    setError(null)
    try {
      if (mode === 'pdf') await savePdf(parsed.idx)
      else await print(parsed.idx)
      if (mode === 'pdf') onClose()
    } catch (e) {
      setError((e as Error).message || String(e))
    } finally {
      setBusy(null)
    }
  }

  const sheets = parsed.idx ? chunk(parsed.idx, per) : []
  const k = (window.innerWidth < 500 ? 105 : 140) / Math.max(lay.w + MARGIN * 2, lay.h + MARGIN * 2) // 미리보기: mm → px

  return (
    <div className="out-backdrop" onClick={() => !busy && onClose()}>
      <div className="out-dlg" role="dialog" aria-label={mode === 'pdf' ? 'PDF로 다운로드' : '인쇄'} onClick={(e) => e.stopPropagation()}>
        <div className="out-head">
          <h3>{mode === 'pdf' ? 'PDF로 다운로드' : '인쇄'}</h3>
          <button className="out-x" onClick={onClose} disabled={!!busy} aria-label="닫기">
            ×
          </button>
        </div>

        <div className="out-body">
        <div className="out-row">
          <span className="out-label">범위</span>
          <div className="chips">
            <button className={`chip small${scope === 'all' ? ' on' : ''}`} onClick={() => setScope('all')}>
              전체 (표지~{total - 1}쪽)
            </button>
            <button className={`chip small${scope === 'view' ? ' on' : ''}`} onClick={() => setScope('view')}>
              {visible.length > 1 ? '현재 두 쪽' : '현재 쪽'} ({viewLabel})
            </button>
            <button className={`chip small${scope === 'custom' ? ' on' : ''}`} onClick={() => setScope('custom')}>
              쪽 지정
            </button>
          </div>
        </div>
        {scope === 'custom' && (
          <div className="out-row">
            <span className="out-label" />
            <input
              className="out-input"
              autoFocus
              inputMode="text"
              placeholder="예: 1-5, 8, 12-15 (표지는 0)"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && run()}
            />
          </div>
        )}

        {mode === 'print' && (
          <>
            <div className="out-row">
              <span className="out-label">용지</span>
              <div className="chips">
                {(['A4', 'A3'] as Paper[]).map((p) => (
                  <button key={p} className={`chip small${paper === p ? ' on' : ''}`} onClick={() => setPaper(p)}>
                    {p}
                  </button>
                ))}
              </div>
            </div>
            <div className="out-row">
              <span className="out-label">방향</span>
              <div className="chips">
                <button className={`chip small${orient === 'portrait' ? ' on' : ''}`} onClick={() => setOrient('portrait')}>
                  세로
                </button>
                <button className={`chip small${orient === 'landscape' ? ' on' : ''}`} onClick={() => setOrient('landscape')}>
                  가로
                </button>
              </div>
            </div>
            <div className="out-row">
              <span className="out-label">한 장에</span>
              <div className="chips">
                <button
                  className={`chip small${per === 1 ? ' on' : ''}`}
                  onClick={() => {
                    setPer(1)
                    setOrient('portrait')
                  }}
                >
                  1쪽
                </button>
                <button
                  className={`chip small${per === 2 ? ' on' : ''}`}
                  onClick={() => {
                    setPer(2)
                    setOrient('landscape')
                  }}
                >
                  2쪽
                </button>
              </div>
            </div>
            <div className="out-preview-head dim">
              미리보기 {sheets.length ? `· 용지 ${sheets.length}장` : ''}
            </div>
            <div className="out-preview">
              {sheets.slice(0, PREVIEW_MAX).map((s, si) => (
                <div
                  key={si}
                  className="out-paper"
                  style={{ width: (lay.w + MARGIN * 2) * k, height: (lay.h + MARGIN * 2) * k, padding: MARGIN * k }}
                >
                  <div className="out-sheet" style={{ flexDirection: lay.dir, gap: GAP * k }}>
                    {s.map((i) => (
                      <PageImg
                        key={i}
                        source={source}
                        path={`${base}/${album.pages[i].small}`}
                        style={{ width: lay.imgW * k, height: lay.imgH * k }}
                      />
                    ))}
                  </div>
                </div>
              ))}
              {sheets.length > PREVIEW_MAX && <div className="out-more dim">외 {sheets.length - PREVIEW_MAX}장</div>}
              {!sheets.length && <div className="out-more dim">쪽을 고르면 여기에 보입니다</div>}
            </div>
          </>
        )}

        {mode === 'pdf' && (
          <p className="out-note dim">
            {scope === 'all' ? '앨범 전체 PDF 를 그대로 받습니다.' : '고른 쪽만 원래 화질 그대로 담은 PDF 를 만듭니다.'}
          </p>
        )}

        {(error || parsed.err) && <p className="out-error">{error || parsed.err}</p>}
        </div>

        <div className="out-actions">
          <button className="btn ghost" onClick={onClose} disabled={!!busy}>
            닫기
          </button>
          <button className="btn primary" onClick={run} disabled={!!busy || !parsed.idx}>
            {busy || (mode === 'pdf' ? 'PDF로 다운로드' : printing ? '다시 인쇄' : '인쇄')}
          </button>
        </div>
      </div>

      {printing &&
        createPortal(
          <div className="print-root">
            <style>{`@page { size: ${paper} ${orient}; margin: ${MARGIN}mm; }`}</style>
            {chunk(printing.urls, per).map((s, si) => (
              <div key={si} className="print-sheet" style={{ width: `${lay.w}mm`, height: `${lay.h}mm`, flexDirection: lay.dir, gap: `${GAP}mm` }}>
                {s.map((u, j) => (
                  <img key={j} src={u} alt="" style={{ width: `${lay.imgW}mm`, height: `${lay.imgH}mm` }} />
                ))}
              </div>
            ))}
          </div>,
          document.body,
        )}
    </div>
  )
}
