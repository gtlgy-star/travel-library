declare module 'page-flip' {
  export interface FlipSetting {
    width: number
    height: number
    size?: 'fixed' | 'stretch'
    minWidth?: number
    maxWidth?: number
    minHeight?: number
    maxHeight?: number
    showCover?: boolean
    usePortrait?: boolean
    autoSize?: boolean
    drawShadow?: boolean
    maxShadowOpacity?: number
    flippingTime?: number
    startPage?: number
    mobileScrollSupport?: boolean
    clickEventForward?: boolean
    useMouseEvents?: boolean
    swipeDistance?: number
    showPageCorners?: boolean
    disableFlipByClick?: boolean
    startZIndex?: number
  }
  export interface FlipEvent<T = unknown> {
    data: T
    object: PageFlip
  }
  export class PageFlip {
    constructor(el: HTMLElement, setting: FlipSetting)
    loadFromHTML(items: NodeListOf<HTMLElement> | HTMLElement[]): void
    updateFromHtml(items: NodeListOf<HTMLElement> | HTMLElement[]): void
    on(event: 'flip', cb: (e: FlipEvent<number>) => void): PageFlip
    on(event: 'changeOrientation', cb: (e: FlipEvent<'portrait' | 'landscape'>) => void): PageFlip
    on(event: 'changeState' | 'init' | 'update', cb: (e: FlipEvent) => void): PageFlip
    flipNext(corner?: 'top' | 'bottom'): void
    flipPrev(corner?: 'top' | 'bottom'): void
    flip(page: number, corner?: 'top' | 'bottom'): void
    turnToPage(page: number): void
    getCurrentPageIndex(): number
    getPageCount(): number
    getOrientation(): 'portrait' | 'landscape'
    getState(): 'read' | 'flipping' | 'user_fold' | 'fold_corner'
    update(): void
    destroy(): void
  }
}
