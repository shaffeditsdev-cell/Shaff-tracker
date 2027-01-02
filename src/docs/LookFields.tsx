// The header, footer, logo and colours of a paper: used for letters (Documents) and for invoices (Invoices).
import { useRef } from 'react'
import '../styles/documents.css'
import { toast } from '../app/lib'
import { logoFromFile } from '../app/proposalData'
import { LOGO_URL, LOOK_COLORS, type Company } from './engine'

/** Only what differs from the company's own; undefined when nothing does. */
export function ownLook(look: Partial<Company>, base: Company): Partial<Company> | undefined {
  const n = { ...look }
  ;(Object.keys(n) as Array<keyof Company>).forEach((k) => { if (n[k] === base[k]) delete n[k] })
  return Object.keys(n).length ? n : undefined
}

const LOOK_TEXT: Array<[string, Array<[keyof Company, string]>]> = [
  ['Header text', [['tagline', 'Line under the logo'], ['email', 'Email'], ['website', 'Website'], ['phone', 'Phone / WhatsApp'], ['addr1', 'Address line 1'], ['addr2', 'Address line 2']]],
  ['Footer text', [['name', 'Company name'], ['regOffice', 'Registered office'], ['gstin', 'GSTIN']]],
]
const lum = (hex: string) => { const n = parseInt(hex.slice(1), 16); return 0.3 * ((n >> 16) & 255) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255) }

/** Everything in the header and footer, the logo and the colours. base: what "Undo" goes back to. page: also the colours of the page itself (letters only). */
export function LookFields({ look, base, page = true, onChange }: { look: Company; base: Company; page?: boolean; onChange(p: Partial<Company>): void }) {
  const file = useRef<HTMLInputElement>(null)
  async function upload(f: File | undefined) {
    if (file.current) file.current.value = ''
    if (!f) return
    try { onChange({ logo: await logoFromFile(f, 900) }) } catch { toast('Could not read that image. Use a PNG or JPG.') }
  }
  return (
    <div className="dz-look">
      <div className="dz-sig">
        <span className="dz-lab">Company logo</span>
        <div className="dz-sig-box dz-logo" style={{ background: look.headBg }}><img src={look.logo || LOGO_URL} alt="Company logo" /></div>
        <div className="dz-sig-acts">
          <button type="button" className="btn ghost" onClick={() => file.current?.click()}>Upload logo</button>
          {look.logo !== base.logo && <button type="button" className="btn ghost" onClick={() => onChange({ logo: base.logo })}>{base.logo ? 'Use the company logo' : 'Use the Shaff Edits logo'}</button>}
          <input ref={file} type="file" aria-label="Company logo file" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden onChange={(e) => upload(e.target.files?.[0])} />
        </div>
        <label className="dz-range">Logo size <input type="range" min={50} max={150} step={5} value={look.logoSize} onChange={(e) => onChange({ logoSize: Number(e.target.value) })} /><b>{look.logoSize}%</b></label>
        {!look.logo && lum(look.headBg) > 150 && <small className="dz-warn">The Shaff Edits logo is white and will be hard to see on this header colour. Upload a dark logo.</small>}
      </div>
      {LOOK_COLORS.filter(([title]) => page || title !== 'Page colours').map(([title, list]) => (
        <fieldset key={title} className="dz-group dz-colors">
          <legend>{title}</legend>
          {list.map(([k, label]) => (
            <div key={k} className="dz-color">
              <input id={'dl-' + k} type="color" value={String(look[k])} onChange={(e) => onChange({ [k]: e.target.value })} />
              <label htmlFor={'dl-' + k}>{label}</label>
              {look[k] !== base[k] && <button type="button" aria-label={'Undo ' + label + ', ' + title} onClick={() => onChange({ [k]: base[k] })}>Undo</button>}
            </div>
          ))}
        </fieldset>
      ))}
      {LOOK_TEXT.map(([title, list]) => (
        <fieldset key={title} className="dz-group">
          <legend>{title}</legend>
          {list.map(([k, label]) => (
            <div key={k} className="dz-field"><label htmlFor={'dl-' + k}>{label}</label><input id={'dl-' + k} value={String(look[k])} onChange={(e) => onChange({ [k]: e.target.value })} /></div>
          ))}
        </fieldset>
      ))}
    </div>
  )
}
