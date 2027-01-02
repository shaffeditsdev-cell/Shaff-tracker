// Downloads for any month or run of months in Business: PDF (Shaff Edits colours), CSV and ODS (OpenDocument spreadsheet).
// Loaded only when someone downloads.
import fontkit from '@pdf-lib/fontkit'
import { PDFDocument, rgb, type PDFFont, type PDFPage } from 'pdf-lib'
import { LOGO_URL } from '../docs/engine'
import regularUrl from '../docs/fonts/DMSans-Regular.ttf?url'
import boldUrl from '../docs/fonts/DMSans-Bold.ttf?url'
import { csvText, inr, saveFile } from './charts'
import type { Client } from './clientData'
import { advanceOf, byCategory, cash, filled, catName, history, leftOf, monthLabel, paidOf, split, sum, sumLeft, totals, type Entry } from './salaryData'

/** The months to include, and what the period is called. */
export interface Period { months: string[]; name: string }
export type Format = 'pdf' | 'csv' | 'ods'
/** What the files are made from. */
export interface Source { entries: Entry[]; clients: Client[] }
/** The months of the period; for a single month, the months before it too. */
const monthRows = (entries: Entry[], p: Period) => (p.months.length > 1 ? filled(entries, p.months).map((m) => ({ month: m, ...totals(entries, m) })) : history(entries, last(p)).reverse())
/** Every payment that moved in these months, by date, whatever month it was for. */
const moved = (entries: Entry[], p: Period) => entries.flatMap((e) => e.payments.filter((x) => p.months.includes(x.on.slice(0, 7) + '-01')).map((x) => ({ e, x }))).sort((a, b) => a.x.on.localeCompare(b.x.on) || a.e.id - b.e.id)
const last = (p: Period) => p.months[p.months.length - 1]
const fileName = (p: Period, ext: string) => 'shaff-edits-money-' + (p.months.length > 1 ? p.months[0].slice(0, 7) + '-to-' : '') + last(p).slice(0, 7) + '.' + ext
const dayText = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
const status = (e: Entry) => (!e.amount ? 'Left out' : e.payments.length && leftOf(e) ? money(paidOf(e)) + ' of ' + money(e.amount) : e.paid_on ? (e.kind === 'income' ? 'Received ' : 'Paid ') + dayText(e.paid_on) : e.kind === 'income' ? 'To receive' : 'To pay')
const money = (n: number) => (n < 0 ? '-' : '') + inr(Math.abs(n))
const paymentText = (e: Entry) => e.payments.map((x) => dayText(x.on) + ': ' + money(x.amount) + (x.advance ? ' advance' : '') + (x.note ? ' (' + x.note + ')' : '')).join('; ')
const profitWord = (n: number) => (n < 0 ? 'Loss' : 'Profit')

// ---------------------------------------------------------------- CSV

function csv({ entries, clients }: Source, p: Period): string {
  const { income, pay, other } = split(entries, p.months)
  const client = (e: Entry) => clients.find((c) => c.id === e.client_id)
  const rows = (type: string, list: Entry[]) => [...list].sort((a, b) => a.month.localeCompare(b.month)).map((e) => [monthLabel(e.month), type, catName(e.category), e.label, client(e)?.name || '', client(e)?.billing || '', e.amount, paidOf(e), leftOf(e), advanceOf(e), status(e), paymentText(e), e.notes])
  const total = (m: string, span: string | string[]) => { const t = totals(entries, span), c = cash(entries, span), line = (k: string, n: number) => [m, 'Total', '', k, '', '', n, '', '', '', '', '', '']
    return [line('Income', t.income), line('Expenses', t.expense), line('Profit or loss', t.profit), line('Still to receive', t.toReceive), line('Still to pay', t.toPay), line('Cash that came in', c.in), line('Cash that went out', c.out)] }
  return csvText(['Month', 'Type', 'Category', 'Name', 'Client', 'Type of client', 'Amount (INR)', 'Paid so far (INR)', 'Left (INR)', 'Of it advance (INR)', 'Status', 'Payments', 'Notes'],
    [...rows('Income', income), ...rows('Team pay', pay), ...rows('Other expense', other), ...(p.months.length > 1 ? filled(entries, p.months).flatMap((m) => total(monthLabel(m), m)) : []), ...total(p.name, p.months)])
}

// ---------------------------------------------------------------- PDF

const C = { black: rgb(0, 0, 0), white: rgb(1, 1, 1), lime: rgb(174 / 255, 1, 0), blue: rgb(38 / 255, 65 / 255, 1), soft: rgb(242 / 255, 243 / 255, 247 / 255), muted: rgb(91 / 255, 96 / 255, 112 / 255), dim: rgb(158 / 255, 164 / 255, 178 / 255) }
interface Col { t: string; w: number; right?: boolean }

async function pdf({ entries, clients }: Source, p: Period): Promise<Uint8Array> {
  const bytes = async (u: string) => { const r = await fetch(u); if (!r.ok) throw new Error('A file for the PDF could not be loaded.'); return r.arrayBuffer() }
  const [rb, bb, lb] = await Promise.all([bytes(regularUrl), bytes(boldUrl), bytes(LOGO_URL)])
  const doc = await PDFDocument.create()
  doc.registerFontkit(fontkit)
  doc.setTitle('Income and expenses, ' + p.name); doc.setAuthor('Shaff Edits')
  const font = await doc.embedFont(rb, { subset: true }), bold = await doc.embedFont(bb, { subset: true }), logo = await doc.embedPng(lb)
  const W = 595, H = 842, M = 40, IN = W - 2 * M, ROW = 21
  let page: PDFPage = doc.addPage([W, H])
  let y = 0
  const cut = (s: string, f: PDFFont, size: number, w: number) => {
    let t = s.replace(/\s+/g, ' ')
    if (f.widthOfTextAtSize(t, size) <= w) return t
    while (t.length > 1 && f.widthOfTextAtSize(t + '…', size) > w) t = t.slice(0, -1)
    return t + '…'
  }
  const text = (s: string, x: number, at: number, size: number, f = font, color = C.black, w = IN, right = false) => {
    const t = cut(s, f, size, w)
    page.drawText(t, { x: right ? x + w - f.widthOfTextAtSize(t, size) : x, y: at, size, font: f, color })
  }
  const next = () => { page = doc.addPage([W, H]); page.drawRectangle({ x: 0, y: H - 8, width: W, height: 8, color: C.lime }); y = H - 44 }
  const room = (h: number) => { if (y - h < 56) next() }

  // Title band
  page.drawRectangle({ x: 0, y: H - 176, width: W, height: 176, color: C.black })
  page.drawImage(logo, { x: M, y: H - 72, width: 110, height: 110 * logo.height / logo.width })
  text('Confidential', M, H - 58, 9, font, C.dim, IN, true)
  text('Income and expenses', M, H - 112, 25, bold, C.white)
  text(p.name, M, H - 134, 14, bold, C.lime)
  const t = totals(entries, p.months)
  const bw = (IN - 20) / 3
  ;[['Income', t.income, C.blue, C.white, t.toReceive ? money(t.toReceive) + ' to receive' : 'All received'],
    ['Expenses', t.expense, C.white, C.black, t.toPay ? money(t.toPay) + ' to pay' : 'All paid'],
    [profitWord(t.profit), Math.abs(t.profit), C.lime, C.black, t.income ? Math.round(Math.abs(t.profit) / t.income * 100) + '% of income' : '']].forEach((b, i) => {
    const [k, n, bg, fg, s] = b as [string, number, typeof C.blue, typeof C.blue, string]
    const x = M + i * (bw + 10), top = H - 152
    page.drawRectangle({ x, y: top - 78, width: bw, height: 78, color: bg, borderColor: C.black, borderWidth: bg === C.white ? 1 : 0 })
    text(k, x + 13, top - 20, 10, font, fg, bw - 26)
    text(money(n), x + 13, top - 45, 20, bold, fg, bw - 26)
    text(n || t.income ? s : '', x + 13, top - 64, 9, font, fg, bw - 26)
  })
  y = H - 262

  const table = (title: string, cols: Col[], rows: string[][], total?: string[]) => {
    // Long names shrink a little before they are cut.
    const size = (c: string, f: PDFFont, w: number) => Math.max(7.5, Math.min(9.5, 9.5 * w / Math.max(1, f.widthOfTextAtSize(c, 9.5))))
    const line = (cells: string[], f: PDFFont, fg: typeof C.black, bg?: typeof C.black) => {
      if (bg) page.drawRectangle({ x: M, y: y - ROW, width: IN, height: ROW, color: bg })
      let x = M
      cells.forEach((c, i) => { const w = cols[i].w * IN - 16; text(c, x + 8, y - 14, size(c, f, w - 0.1), f, fg, w, cols[i].right); x += cols[i].w * IN })
      y -= ROW
    }
    const head = () => line(cols.map((c) => c.t), bold, C.white, C.black)
    room(34 + ROW * 3)
    text(title, M, y - 13, 13.5, bold); y -= 24
    head()
    if (!rows.length) line(['Nothing here', ...cols.slice(1).map(() => '')], font, C.muted)
    rows.forEach((r, i) => { if (y - ROW < 56) { next(); head() } line(r, font, C.black, i % 2 ? C.soft : undefined) })
    if (total) { if (y - ROW < 56) next(); line(total, bold, C.black, C.lime) }
    y -= 22
  }
  const c = cash(entries, p.months), many = p.months.length > 1
  const num = (t: string, w: number): Col => ({ t, w, right: true })
  table('At a glance', [{ t: '', w: 0.7 }, num('Amount', 0.3)], [['Income', money(t.income)], ['Team pay', money(t.pay)], ['Other expenses', money(t.expense - t.pay)], ['Still to receive', money(t.toReceive)], ['Still to pay', money(t.toPay)], ['Cash that came in', money(c.in)], ['Cash that went out', money(c.out)]], [profitWord(t.profit), money(Math.abs(t.profit))])
  table('Month by month', [{ t: 'Month', w: 0.34 }, num('Income', 0.22), num('Expenses', 0.22), num('Profit', 0.22)],
    monthRows(entries, p).map((h) => [monthLabel(h.month), money(h.income), money(h.expense), money(h.profit)]), many ? ['Total', money(t.income), money(t.expense), money(t.profit)] : undefined)
  const cats = byCategory(entries, p.months)
  table('Where the money went', [{ t: 'Category', w: 0.6 }, { t: 'Share', w: 0.15, right: true }, { t: 'Amount', w: 0.25, right: true }],
    cats.map((c) => [c.k, Math.round(c.v / t.expense * 100) + '%', money(c.v)]), ['Total expenses', '', money(t.expense)])
  const cols: Col[] = [{ t: 'Name', w: 0.36 }, { t: 'Category', w: 0.265 }, { t: 'Status', w: 0.225 }, { t: 'Amount', w: 0.15, right: true }]
  const s = split(entries, p.months)
  // One line per client and per person: billed or due, settled, left.
  const people = (l: Entry[], name: (e: Entry) => string) => [...new Set(l.filter((e) => e.amount > 0).map(name))].sort().map((k) => { const m = l.filter((e) => name(e) === k); return { k, m, due: sum(m), left: sumLeft(m) } })
  const by = people(s.income, (e) => clients.find((x) => x.id === e.client_id)?.name || e.label)
  table('What each client paid', [{ t: 'Client', w: 0.34 }, { t: 'Type', w: 0.18 }, num('Agreed', 0.16), num('Received', 0.16), num('Left', 0.16)],
    by.map((x) => [x.k, clients.find((q) => q.id === x.m[0].client_id)?.billing || '', money(x.due), money(x.due - x.left), money(x.left)]), ['Total', '', money(t.income), money(t.income - t.toReceive), money(t.toReceive)])
  const team = people(s.pay, (e) => (e.person_id ? s.pay.find((q) => q.person_id === e.person_id && q.source_key)?.label : '') || e.label)
  table('What each person was paid', [{ t: 'Name', w: 0.36 }, num('Pay', 0.16), num('Paid', 0.16), num('Of it advance', 0.17), num('Left', 0.15)],
    team.map((x) => [x.k, money(x.due), money(x.due - x.left), money(x.m.reduce((n, e) => n + advanceOf(e), 0)), money(x.left)]), ['Total', money(t.pay), money(t.pay - sumLeft(s.pay)), money(s.pay.reduce((n, e) => n + advanceOf(e), 0)), money(sumLeft(s.pay))])
  const rows = (l: Entry[]) => (many ? [...l].sort((a, b) => a.month.localeCompare(b.month)) : l).map((e) => [(many ? monthLabel(e.month, true) + ' · ' : '') + e.label, catName(e.category), status(e), money(e.amount)])
  table('Income', cols, rows(s.income), ['Total income', '', '', money(t.income)])
  table('Team pay', cols, rows(s.pay), ['Total team pay', '', '', money(sum(s.pay))])
  table('Other expenses', cols, rows(s.other), ['Total other expenses', '', '', money(sum(s.other))])
  table('Every payment', [{ t: 'Date', w: 0.17 }, { t: 'Name', w: 0.35 }, { t: 'Note', w: 0.2 }, num('In', 0.14), num('Out', 0.14)],
    moved(entries, p).map(({ e, x }) => [dayText(x.on), e.label, [x.advance ? 'Advance' : '', x.note].filter(Boolean).join(', '), e.kind === 'income' ? money(x.amount) : '', e.kind === 'expense' ? money(x.amount) : '']), ['Total', '', '', money(c.in), money(c.out)])

  const pages = doc.getPages()
  pages.forEach((sheet, i) => {
    page = sheet
    sheet.drawRectangle({ x: M, y: 38, width: IN, height: 0.7, color: C.dim })
    text('Shaff Edits · ' + p.name, M, 24, 8.5, font, C.muted)
    text('Page ' + (i + 1) + ' of ' + pages.length, M, 24, 8.5, font, C.muted, IN, true)
  })
  return doc.save()
}

// ---------------------------------------------------------------- ODS

const xml = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;') // eslint-disable-line no-control-regex

const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
/** A zip without compression: all an .ods needs. */
function zip(files: Array<[string, string | Uint8Array]>): Uint8Array {
  const enc = new TextEncoder(), parts: Uint8Array[] = [], dir: Uint8Array[] = []
  let at = 0
  const pack = (f: Array<[number, 2 | 4]>) => { const b = new Uint8Array(f.reduce((n, x) => n + x[1], 0)), v = new DataView(b.buffer); let o = 0; f.forEach(([n, w]) => { if (w === 2) v.setUint16(o, n, true); else v.setUint32(o, n, true); o += w }); return b }
  for (const [name, body] of files) {
    const n = enc.encode(name), d = typeof body === 'string' ? enc.encode(body) : body
    let crc = 0xffffffff
    for (const x of d) crc = CRC[(crc ^ x) & 255] ^ (crc >>> 8)
    crc = (crc ^ 0xffffffff) >>> 0
    // version, UTF-8 names, stored, time 0, 1 Jan 1980, checksum, sizes, name length, no extra
    const meta: Array<[number, 2 | 4]> = [[20, 2], [0x800, 2], [0, 2], [0, 2], [33, 2], [crc, 4], [d.length, 4], [d.length, 4], [n.length, 2], [0, 2]]
    parts.push(pack([[0x04034b50, 4], ...meta]), n, d)
    dir.push(pack([[0x02014b50, 4], [20, 2], ...meta, [0, 2], [0, 2], [0, 2], [0, 4], [at, 4]]), n)
    at += 30 + n.length + d.length
  }
  const size = dir.reduce((n, b) => n + b.length, 0)
  const all = [...parts, ...dir, pack([[0x06054b50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [size, 4], [at, 4], [0, 2]])]
  const out = new Uint8Array(all.reduce((n, b) => n + b.length, 0))
  let o = 0
  all.forEach((b) => { out.set(b, o); o += b.length })
  return out
}

type Cell = string | number
export function odsBytes(entries: Entry[], p: Period): Uint8Array {
  const t = totals(entries, p.months), s = split(entries, p.months), c = cash(entries, p.months)
  const cell = (c: Cell, st: string) => typeof c === 'number'
    ? `<table:table-cell table:style-name="${st}n" office:value-type="currency" office:currency="INR" office:value="${c}"><text:p>${xml(money(c))}</text:p></table:table-cell>`
    : `<table:table-cell table:style-name="${st}" office:value-type="string"><text:p>${xml(c)}</text:p></table:table-cell>`
  const row = (cells: Cell[], st = 'b') => `<table:table-row>${cells.map((c) => cell(c, st)).join('')}</table:table-row>`
  const sheet = (name: string, widths: string[], rows: string[]) => `<table:table table:name="${name}">${widths.map((w) => `<table:table-column table:style-name="${w}"/>`).join('')}${rows.join('')}</table:table>`
  const list = (name: string, l: Entry[], total: string) => sheet(name, ['cw', 'cw', 'cw', 'cn', 'cw'],
    [row(['Name', 'Category', 'Status', 'Amount', 'Payments and notes'], 'h'), ...l.map((e) => row([e.label, catName(e.category), status(e), e.amount, [paymentText(e), e.notes].filter(Boolean).join('. ')])), row([total, '', '', sum(l), ''], 't')])
  const body = [
    sheet('Summary', ['cw', 'cn', 'cn', 'cn'], [
      row(['Shaff Edits: income and expenses', '', '', ''], 'h'), row([p.name, '', '', ''], 'h'), row(['', '', '', '']),
      row(['Income', t.income]), row(['Expenses', t.expense]), row([profitWord(t.profit), Math.abs(t.profit)], 't'), row(['Still to receive', t.toReceive]), row(['Still to pay', t.toPay]), row(['Came in during this period', c.in]), row(['Went out during this period', c.out]), row(['', '']),
      row(['Expenses by category', 'Amount'], 'h'), ...byCategory(entries, p.months).map((c) => row([c.k, c.v])), row(['Total expenses', t.expense], 't'), row(['', '']),
      row(['Month by month', 'Income', 'Expenses', 'Profit'], 'h'), ...monthRows(entries, p).map((h) => row([monthLabel(h.month), h.income, h.expense, h.profit])),
    ]),
    list('Income', s.income, 'Total income'), list('Team pay', s.pay, 'Total team pay'), list('Other expenses', s.other, 'Total other expenses'),
  ].join('')
  const style = (n: string, bg: string, fg: string, b: boolean) => ['', 'n'].map((x) => `<style:style style:name="${n + x}" style:family="table-cell"${x ? ' style:data-style-name="inr"' : ''}><style:table-cell-properties${bg ? ` fo:background-color="${bg}"` : ''} fo:padding="0.08cm"/><style:text-properties fo:color="${fg}" style:font-name="DM Sans"${b ? ' fo:font-weight="bold"' : ''}/></style:style>`).join('')
  const col = (n: string, w: string) => `<style:style style:name="${n}" style:family="table-column"><style:table-column-properties style:column-width="${w}"/></style:style>`
  const ns = 'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:number="urn:oasis:names:tc:opendocument:xmlns:datastyle:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0"'
  const content = `<?xml version="1.0" encoding="UTF-8"?><office:document-content ${ns} office:version="1.2"><office:font-face-decls><style:font-face style:name="DM Sans" svg:font-family="'DM Sans'"/></office:font-face-decls><office:automatic-styles><number:currency-style style:name="inr"><number:currency-symbol>₹</number:currency-symbol><number:number number:decimal-places="0" number:min-integer-digits="1" number:grouping="true"/></number:currency-style>${col('cw', '6cm')}${col('cn', '3.6cm')}${style('h', '#000000', '#aeff00', true)}${style('b', '', '#0a0a0a', false)}${style('t', '#aeff00', '#000000', true)}</office:automatic-styles><office:body><office:spreadsheet>${body}</office:spreadsheet></office:body></office:document-content>`
  const type = 'application/vnd.oasis.opendocument.spreadsheet'
  return zip([['mimetype', type], ['content.xml', content],
    ['META-INF/manifest.xml', `<?xml version="1.0" encoding="UTF-8"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2"><manifest:file-entry manifest:full-path="/" manifest:version="1.2" manifest:media-type="${type}"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/></manifest:manifest>`]])
}

// ---------------------------------------------------------------- one file, or one for every month

const TYPES: Record<Format, string> = { pdf: 'application/pdf', csv: 'text/csv;charset=utf-8', ods: 'application/vnd.oasis.opendocument.spreadsheet' }
const make = async (f: Format, src: Source, p: Period): Promise<string | Uint8Array> => (f === 'pdf' ? pdf(src, p) : f === 'csv' ? csv(src, p) : odsBytes(src.entries, p))

/** Make the download. `each`: a file for every month that has something in it, together in one zip. */
export async function toFile(src: Source, p: Period, f: Format, each: boolean): Promise<void> {
  const months = filled(src.entries, p.months)
  if (!months.length) throw new Error('There is nothing in these months yet.')
  if (!each || months.length === 1) {
    const only = each ? { months, name: monthLabel(months[0]) } : p
    return saveFile(fileName(only, f), (await make(f, src, only)) as BlobPart, TYPES[f])
  }
  const files: Array<[string, string | Uint8Array]> = []
  for (const m of months) { const one = { months: [m], name: monthLabel(m) }; files.push([fileName(one, f), await make(f, src, one)]) }
  return saveFile(fileName(p, 'zip'), zip(files) as BlobPart, 'application/zip')
}
