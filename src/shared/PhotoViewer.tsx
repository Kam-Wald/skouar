export interface ViewerItem {
  id: string
  blob: Blob
  w: number
  h: number
  caption: string
}

export interface ViewerAction {
  label: string
  ariaLabel: string
  onClick: (item: ViewerItem) => void
}

type ViewerSlideData = { src: string; width: number; height: number; alt: string; __viewerItem?: ViewerItem }

type UIElementDataLike = {
  name?: string
  appendTo?: 'bar' | 'wrapper' | 'root'
  order?: number
  isButton?: boolean
  html?: string | { inner: string; isCustomSVG?: boolean }
  ariaLabel?: string
  title?: string
  onInit?: (element: HTMLElement) => void
  onClick?: (e: MouseEvent, element: HTMLElement, pswp: PhotoSwipeInstance) => void
}

type PhotoSwipeInstance = {
  init: () => void
  destroy: () => void
  on: (event: string, fn: (...args: never[]) => void) => void
  ui: { registerElement: (data: UIElementDataLike) => void }
  currSlide: { data: ViewerSlideData }
}

type PhotoSwipeCtor = new (opts: Record<string, unknown>) => PhotoSwipeInstance

let loading: Promise<PhotoSwipeCtor> | null = null
const loadPhotoSwipe = (): Promise<PhotoSwipeCtor> => {
  if (!loading) {
    loading = Promise.all([import('photoswipe'), import('photoswipe/dist/photoswipe.css')]).then(([m]) => m.default as unknown as PhotoSwipeCtor)
  }
  return loading
}

/**
 * Visionneuse commune (PhotoSwipe, chargée au premier agrandissement).
 * Les URL d'objets sont créées ici et révoquées à la fermeture ; le focus est rendu à l'élément d'origine.
 */
export async function openPhotoViewer(items: ViewerItem[], index: number, opts: { action?: ViewerAction; returnFocus?: HTMLElement | null } = {}): Promise<void> {
  if (!items.length) return
  const PhotoSwipe = await loadPhotoSwipe()
  const urls = items.map((it) => URL.createObjectURL(it.blob))
  const dataSource: ViewerSlideData[] = items.map((it, i) => ({
    src: urls[i],
    width: Math.max(1, it.w),
    height: Math.max(1, it.h),
    alt: it.caption,
    __viewerItem: it
  }))
  const container = document.createElement('div')
  container.className = 'pswp'
  container.setAttribute('tabindex', '-1')
  container.setAttribute('role', 'dialog')
  container.setAttribute('aria-label', 'Visionneuse d’images')
  document.body.appendChild(container)

  let captionEl: HTMLElement | null = null
  const start = Math.max(0, Math.min(index, items.length - 1))
  const pswp = new PhotoSwipe({
    dataSource,
    index: start,
    bgOpacity: 0.92,
    showHideAnimationType: 'zoom',
    closeOnVerticalDrag: true
  })

  pswp.on('uiRegister', () => {
    pswp.ui.registerElement({
      name: 'skouar-caption',
      appendTo: 'bar',
      order: 1,
      isButton: false,
      html: items[start]?.caption ?? '',
      onInit: (el) => {
        captionEl = el
        el.classList.add('skouar-pswp-caption')
      }
    })
    if (opts.action) {
      pswp.ui.registerElement({
        name: 'skouar-action',
        appendTo: 'bar',
        order: 8,
        isButton: true,
        html: opts.action.label,
        ariaLabel: opts.action.ariaLabel,
        title: opts.action.label,
        onClick: (_e, _el, p) => {
          const cur = p.currSlide?.data?.__viewerItem
          if (cur) opts.action!.onClick(cur)
        }
      })
    }
  })
  pswp.on('change', () => {
    const cur = pswp.currSlide?.data?.__viewerItem
    if (captionEl && cur) captionEl.textContent = cur.caption
  })
  pswp.on('close', () => {
    pswp.destroy()
    container.remove()
    for (const u of urls) URL.revokeObjectURL(u)
    opts.returnFocus?.focus()
  })
  pswp.init()
}
