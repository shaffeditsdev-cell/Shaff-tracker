// Draws A4 pages (.pg-wrap, 794 x 1123 px) to a real PDF file: proposals and invoices.
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'

export const PAGE_W = 794 // A4 at 96 dpi
export const PAGE_H = 1123

export async function pagesPdf(pages: ReactNode, vars: object): Promise<Blob> {
  const [{ default: html2canvas }, { pagesToPdf, PDF_PX }] = await Promise.all([import('html2canvas-pro'), import('../calendarPdf')])
  const host = document.createElement('div')
  host.className = 'pp-print pp-raster'
  Object.entries(vars).forEach(([k, v]) => host.style.setProperty(k, String(v)))
  document.body.appendChild(host)
  const root = createRoot(host)
  try {
    root.render(pages)
    await new Promise((r) => setTimeout(r, 400)) // let titles fit and pictures load
    await document.fonts?.ready
    const shots: string[] = []
    for (const el of Array.from(host.querySelectorAll<HTMLElement>('.pg-wrap'))) {
      const shot = await html2canvas(el, { scale: PDF_PX.w / PAGE_W, width: PAGE_W, height: PAGE_H, backgroundColor: '#ffffff', useCORS: true, logging: false,
        onclone: (doc) => { const h = doc.querySelector<HTMLElement>('.pp-raster'); if (h) { h.style.visibility = 'visible'; h.style.left = '0px' } } })
      const c = document.createElement('canvas')
      c.width = PDF_PX.w; c.height = PDF_PX.h
      const g = c.getContext('2d')!
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height)
      g.drawImage(shot, 0, 0, c.width, c.height)
      shots.push(c.toDataURL('image/jpeg', 0.9))
    }
    if (!shots.length) throw new Error('Every page is hidden. Switch one on first.')
    return pagesToPdf(shots)
  } finally { root.unmount(); host.remove() }
}
