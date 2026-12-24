export interface AlbumSummary {
  id: string
  title: string
  start: string
  end: string
  year: number
  regions: string[]
  folder: string
  cover: string
  page_count: number
  pdf: string | null
  photos: number
  version: number
  updated_at: string
  theme?: string | null
  colors?: { paper: string; ink: string; accent: string; mode: string } | null
}

export interface LibraryIndex {
  schema: number
  updated_at: string
  albums: AlbumSummary[]
}

export interface Slot {
  x: number
  y: number
  w: number
  h: number
  photo: string
  spread?: boolean
}

export interface PageInfo {
  index: number
  kind: string
  layout: string | null
  file: string
  small: string
  slots: Slot[]
}

export interface PhotoInfo {
  file: string
  w: number
  h: number
  taken_at: string
  place: string | null
}

export interface Album {
  id: string
  title: string
  start: string
  end: string
  year: number
  regions: string[]
  folder: string
  cover: string
  pdf: string | null
  page_width: number
  page_height: number
  page_count: number
  pages: PageInfo[]
  photos: PhotoInfo[]
  stats: { photos_total: number; photos_selected: number; distance_km: number; stops: number; days: number }
  design?: { scores?: Record<string, number> } // 엔진이 사진 내용을 보고 매긴 점수 (음악 고르기)
}

/** 공유 링크로 연 앨범: 서재 목록 없이 album.json 만으로 요약을 만든다 */
export function summaryOf(a: Album): AlbumSummary {
  const { id, title, start, end, year, regions, cover, page_count, pdf } = a
  return { id, title, start, end, year, regions, cover, page_count, pdf, folder: '.', photos: a.photos.length, version: 0, updated_at: '' }
}
