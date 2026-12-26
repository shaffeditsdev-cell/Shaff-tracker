// Demo mode only (npm run demo): stands in for @supabase/supabase-js with sample
import { syncFee, type Fee } from '../src/app/fees'
// team and tasks kept in memory. Sign in with a role's short name as the email,
// e.g. founder@demo, web-developer@demo, coordinator@demo, video-editor@demo, any password. Nothing is saved; reload to reset.
/* eslint-disable @typescript-eslint/no-explicit-any */

const day = (n: number) => { const x = new Date(); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10) }
const P = (id: string, name: string, role: string, extra: any = {}) => {
  return { id, email: id + '@demo', full_name: name, role_title: role, phone: '', services: [], status: 'approved', is_owner: false, viewer: role, created_at: '2026-12-02T10:00:00Z', ...extra }
}
// One sample account per role, with made-up names. Real people sign up once the app is live.
const people: any[] = [
  // The Founder signs in as founder@demo and is hi@shaffedits.com, the only account with Client calendars.
  P('founder', 'Arjun Rao', 'Founder & Creative Director', { is_owner: true, viewer: 'Owner', email: 'hi@shaffedits.com' }),
  P('web-developer', 'Meera Nair', 'Web Developer & Search Marketing Specialist'),
  P('coordinator', 'Kavya Iyer', 'Content & Social Media Coordinator'),
  P('video-editor', 'Rohan Das', 'Video Editor'),
  P('graphic-designer', 'Nisha Patel', 'Graphic Designer'),
  P('paid-social-intern', 'Dev Menon', 'Web Developer & Paid Social Intern'),
  P('content-intern', 'Tara Singh', 'Content & Social Media Intern'),
]
let nextId = 100
const T = (title: string, client: string, service: string, owner: string | null, role: string | null, by: string, status: string, due: number) =>
  ({ id: nextId++, title, client, service, owner_id: owner, assignee_role: role, created_by: by, status, cadence: 'Weekly', due: day(due), done_on: null, notes: '', created_at: '2026-12-01T10:00:00Z' })
const tasks: any[] = [
  T('Festive carousel designs x6', 'Sample client A', 'Design', null, 'Graphic Designer', 'coordinator', 'To do', 0),
  T('Menu poster', 'Sample client B', 'Design', 'graphic-designer', 'Graphic Designer', 'founder', 'In progress', -1),
  T('Brand reel edit, 30s', 'Sample client B', 'Video', 'video-editor', 'Video Editor', 'founder', 'In progress', -2),
  T('Weekly Instagram captions', 'Sample client C', 'Content', null, 'Content & Social Media Intern', 'coordinator', 'To do', 1),
  T('Lead ad campaign setup', 'Sample client C', 'Meta Ads', 'paid-social-intern', 'Web Developer & Paid Social Intern', 'founder', 'In progress', 0),
  T('Website homepage build', 'Sample client A', 'Website', 'web-developer', 'Web Developer & Search Marketing Specialist', 'founder', 'In progress', 3),
  T('Monthly content calendar', 'Sample client A', 'Content', 'coordinator', 'Content & Social Media Coordinator', 'founder', 'In review', 1),
]

// Demo history: finished work over the last 100 days, so Overview charts have something to draw.
{
  const svc = ['Design', 'Video', 'Content', 'Meta Ads', 'Website']
  const who = ['graphic-designer', 'video-editor', 'coordinator', 'paid-social-intern', 'web-developer']
  const cl = ['Sample client A', 'Sample client B', 'Sample client C']
  let r = 7
  const rnd = () => { r = (r * 9301 + 49297) % 233280; return r / 233280 }
  for (let a = 100; a >= 1; a--) {
    const n = Math.floor(rnd() * (a < 30 ? 4 : 3))
    for (let k = 0; k < n; k++) {
      const i = Math.floor(rnd() * 5), took = 1 + Math.floor(rnd() * 6), late = rnd() < 0.2 ? 1 + Math.floor(rnd() * 2) : 0
      const t: any = T('Past work ' + (tasks.length + 1), cl[Math.floor(rnd() * 3)], svc[i], who[i], null, 'founder', 'Shared with client', -a + took - late)
      t.created_at = new Date(Date.now() - a * 864e5).toISOString()
      t.done_on = day(-a + took); if (-a + took <= 0) tasks.push(t)
    }
  }
}
const comments: any[] = []
const C = (kind: string, title: string, client: string, format: string, status: string, d: number, body: string) =>
  ({ id: nextId++, kind, title, client, format, platform: 'Instagram', author: 'Kavya Iyer', publish_date: day(d), status, body, links: [], idea_id: null, created_at: new Date().toISOString() })
const contentRows: any[] = [
  C('ideation', 'Festive offer: 5 reel concepts', 'Sample client A', 'Reel', 'Finalized', 6, 'Hook 1: "You have 3 days left..."\nHook 2: behind the scenes of the festive menu'),
  C('ideation', 'Customer story carousel', 'Sample client B', 'Carousel', 'Brainstorm', 10, 'Before / after, three slides, quote at the end'),
  C('copy', 'Trainer spotlight reel script', 'Sample client A', 'Reel', 'Writing', 3, 'HOOK:\nMeet the coach who...'),
]
// Colour labels, client logos and status history (25_workflow.sql, 26_task_board.sql).
;['Needs attention', '', '', 'Next in line', '', 'Carried forward', 'To be uploaded'].forEach((l, i) => { tasks[i].label = l; tasks[i].created_at = new Date(Date.now() - (i + 2) * 30 * 36e5).toISOString() })
tasks.forEach((t) => { t.label = t.label || ''; t.stage = null; t.content_id = null })
// The last few finished pieces: some still to deliver or post. Older ones were finished before this was kept.
tasks.filter((t) => t.done_on && ['Content', 'Design', 'Video'].includes(t.service)).slice(-9).forEach((t, i) => { t.delivery = i % 3 ? 'Delivered to client' : 'Not delivered'; t.posting = ['Not posted', 'Posted', 'Not for posting'][i % 4 % 3] })
tasks.unshift({ ...T('Write copy: Trainer spotlight reel script', 'Sample client A', 'Content', 'coordinator', 'Content & Social Media Coordinator', 'founder', 'In progress', 2), label: '', stage: 'Write copy', content_id: contentRows[2].id })
const logos: any[] = []
const history: any[] = []
tasks.forEach((t) => { if (t.done_on) history.push({ id: nextId++, kind: 'task', item_id: t.id, from_status: null, to_status: 'To do', changed_by: null, changed_at: t.created_at }, { id: nextId++, kind: 'task', item_id: t.id, from_status: 'To do', to_status: 'Shared with client', changed_by: null, changed_at: new Date(t.done_on + 'T12:00').toISOString() }) })
// ?demo-old: the database before 26_task_board.sql (no labels, logos or history).
const OLD = new URLSearchParams(location.search).has('demo-old')
contentRows.push({ ...C('copy', 'Mislabelled caption', 'Sample client B', 'Static', 'Writing', -4, 'x'), label: 'Completed' })
const invites: any[] = []
// Client calendars (11_client_calendar.sql).
const calendars: any[] = []
const calItems: any[] = []
// Sample sign-ins: today and the last few days.
const at = (dayOff: number, h: number, m: number) => { const d = new Date(); d.setDate(d.getDate() + dayOff); d.setHours(h, m, 0, 0); return d.toISOString() }
const S = (uid: string, d: number, h1: number, m1: number, h2: number | null, m2: number, ended: boolean, device: string) =>
  ({ id: nextId++, user_id: uid, started_at: at(d, h1, m1), last_seen_at: h2 === null ? new Date().toISOString() : at(d, h2, m2), ended_at: ended && h2 !== null ? at(d, h2, m2) : null, device })
const sessions: any[] = [
  S('graphic-designer', 0, 9, 4, null, 0, false, 'Windows · Chrome'),
  S('video-editor', 0, 9, 32, 12, 48, true, 'Mac · Safari'),
  S('coordinator', 0, 10, 15, 11, 2, false, 'Android phone · Chrome'),
  S('paid-social-intern', -1, 9, 50, 18, 5, true, 'Windows · Edge'),
  S('content-intern', -1, 11, 0, 15, 40, true, 'iPhone · Safari'),
  S('graphic-designer', -2, 9, 10, 17, 55, true, 'Windows · Chrome'),
]

// Sample attendance: the last 5 weeks for every teammate (not the Founder), with statuses.
const attendance: any[] = []
const attStatus: any[] = []
{
  const ymd = (d: Date) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
  let seed = 7
  const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280 }
  const team = people.filter((x) => !x.is_owner)
  for (let off = -35; off <= 0; off++) {
    const d = new Date(); d.setDate(d.getDate() + off)
    if (d.getDay() === 0) continue
    for (const p of team) {
      if (off < 0 && rnd() < 0.1) continue // absent
      if (off === 0 && (p.id === 'paid-social-intern' || p.id === 'content-intern')) continue // not in yet today
      const t = (h: number) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setTime(x.getTime() + h * 3600e3); return x }
      const start = 9 + rnd() * 1.2
      const now = Date.now() / 3600e3 - t(0).getTime() / 3600e3
      const missed = off < 0 && rnd() < 0.07
      const end = off === 0 ? null : start + 7 + rnd() * 2.5
      const id = nextId++
      const plan: Array<[string, number]> = [['Working', start], ['In a meeting', start + 0.5 + rnd()], ['Working', start + 2], ['Lunch', start + 3.5 + rnd() * 0.5], ['Working', start + 4.4], ['Break', start + 6.2], ['Working', start + 6.5]]
      if (rnd() < 0.2) plan.push(['Personal time', start + 7], ['Working', start + 7.5])
      const segs = plan.filter(([, h]) => (end === null ? h < now : h < end))
      if (!segs.length) continue
      const lastStart = segs[segs.length - 1][1]
      const out = end === null ? null : missed ? t(18.5) : t(end)
      void lastStart
      attendance.push({ id, user_id: p.id, day: ymd(d), punch_in: t(start).toISOString(), punch_out: out ? out.toISOString() : null, auto_out: missed })
      segs.forEach(([st, h], i) => {
        const next = segs[i + 1]?.[1]
        const ended = next !== undefined ? t(next) : out
        attStatus.push({ id: nextId++, attendance_id: id, user_id: p.id, status: st, started_at: t(h).toISOString(), ended_at: ended ? ended.toISOString() : null })
      })
    }
  }
}
// Sample leave requests.
const L = (uid: string, type: string, a: number, b: number, status: string, reason: string, ago: number) =>
  ({ id: nextId++, user_id: uid, leave_type: type, start_date: day(a), end_date: day(b), reason, status, decided_at: status === 'Pending' ? null : new Date(Date.now() - ago * 864e5 + 36e5).toISOString(), decision_note: '', created_at: new Date(Date.now() - ago * 864e5).toISOString() })
const leaves: any[] = [
  L('video-editor', 'Planned', 9, 11, 'Pending', 'My cousin’s wedding in Kozhikode. I will deliver the brand reel edit before I leave and keep my phone on for urgent fixes.', 1),
  L('content-intern', 'Unplanned', 2, 2, 'Pending', 'University exam was rescheduled to this day, I need to attend. I will post the scheduled stories in the morning.', 0),
  L('graphic-designer', 'Sick', -6, -6, 'Approved', 'High fever since last night, doctor advised rest for a day.', 7),
]
const todayYmd = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') }

// Meetings + Google Calendar (demo: connection kept per tab, events are pretend).
const meetings: any[] = []
const gcalOn = { has: (id: string) => (sessionStorage.getItem('demo-gcal') || '').split(',').includes(id), add: (id: string) => sessionStorage.setItem('demo-gcal', id), delete: (_id: string) => sessionStorage.removeItem('demo-gcal'), list: () => (sessionStorage.getItem('demo-gcal') || '').split(',').filter(Boolean) }
const KEY = 'shaff-demo-user'
// Preview: open straight in as the Founder (no login page). ?demo-as=<id> signs in as someone else; Sign out still shows the login page.
{ const q = new URLSearchParams(location.search).get('demo-as'); if (q) sessionStorage.setItem(KEY, q); else if (!sessionStorage.getItem(KEY) && !sessionStorage.getItem(KEY + '-out')) sessionStorage.setItem(KEY, 'founder') }
const meId = () => sessionStorage.getItem(KEY)
const me = () => people.find((p) => p.id === meId()) || null
const full = (p: any) => p && (p.is_owner || p.role_title === 'Founder & Creative Director' || p.role_title === 'Web Developer & Search Marketing Specialist')
// Client calendars: hi@shaffedits.com only, like the database rule (11_client_calendar.sql).
const calOwner = () => { const p = me(); return !!p && p.is_owner && p.status === 'approved' && p.email === 'hi@shaffedits.com' }
const CAL_TABLES = ['client_calendars', 'calendar_items']
const sees = (t: any) => { const p = me(); if (!p) return false; return full(p) || t.owner_id === p.id || t.created_by === p.id || (t.assignee_role && t.assignee_role === p.role_title) || (t.co_owner_ids || []).includes(p.id) || (t.co_roles || []).includes(p.role_title) }
const listeners: Array<(ev: string, s: any) => void> = []
const session = () => (me() ? { user: { id: me().id, email: me().email } } : null)

// A website and a monthly plan, for Convert to invoice. Both have the usual 50/25/25 split.
const proposals: any[] = [{ id: nextId++, client: 'Sample bakery', updated_at: new Date().toISOString(), data: { client: 'Sample bakery', show: { web: true, content: false, ads: false }, web: { selected: 0, plans: [{ name: 'Static website', price: 85000, items: ['Up to 8 pages'], foot: 'Timeline: 3 weeks' }, { name: 'Shopify store', price: 120000, items: ['Up to 40 products', 'Payments and delivery set up'], foot: 'Timeline: 5 weeks' }] } } },
  { id: nextId++, client: 'Sample client B', updated_at: new Date().toISOString(), data: { client: 'Sample client B', show: { content: true, ads: false }, content: { selected: 1, plans: [{ name: 'Option 1', price: 28000, items: ['8 reels'], foot: '' }, { name: 'Option 2', price: 38000, items: ['11 reels', '5 static posts'], foot: '' }, { name: 'Option 3', price: 52000, items: ['14 reels', '7 static posts', '2 shoot days'], foot: '' }] } } },
  // No option selected yet, and two services.
  { id: nextId++, client: 'Sample salon', updated_at: new Date().toISOString(), data: { client: 'Sample salon', show: { content: true, ads: true }, content: { selected: -1, plans: [{ name: 'Option 1', price: 30000, items: ['8 reels'], foot: '' }, { name: 'Option 2', price: 42000, items: ['11 reels'], foot: '' }] }, ads: { selected: 1, plans: [{ name: 'Option 1', price: 12000, items: ['6 ads live'], foot: '' }, { name: 'Option 2', price: null, items: ['12 ads live'], foot: '' }] } } }]
const leads: any[] = [
  { id: nextId++, name: 'Sample lead café', contact_person: 'Arjun', phone: '+91 90000 11111', email: '', instagram: '@samplecafe', location: 'Chennai', source: 'Instagram', services: ['Content', 'Meta Ads'], budget: 30000, stage: 'Meeting', follow_up: day(-1), notes: 'Wants reels + ads for the new outlet.', created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  ...([['Sample salon', 'Referral', 'Proposal sent', 45000, 2, 4], ['Sample gym', 'Instagram', 'New', 25000, 0, 1], ['Sample bakery', 'Website', 'Won', 35000, null, 20], ['Sample clinic', 'WhatsApp', 'Lost', 60000, null, 40], ['Sample boutique', 'Instagram', 'Contacted', 20000, 1, 9], ['Sample cafe 2', 'Ads', 'Negotiating', 55000, 3, 14], ['Sample studio', 'Referral', 'Won', 40000, null, 55], ['Sample hotel', 'Cold outreach', 'New', 90000, 0, 3], ['Sample store', 'Instagram', 'Meeting', 30000, -2, 25], ['Sample school', 'Website', 'Lost', 50000, null, 70]] as const)
    .map(([name, source, stage, budget, f, a]) => ({ id: nextId++, name, contact_person: '', phone: '', email: '', instagram: '', location: 'Chennai', source, services: ['Content'], budget, stage, follow_up: f === null ? null : day(f), notes: '', created_at: new Date(Date.now() - a * 864e5).toISOString(), updated_at: new Date().toISOString() })),
]
const clients: any[] = [
  { id: nextId++, name: 'Sample client A', contact_person: 'Priya', phone: '+91 98765 43210', email: 'priya@example.com', instagram: '@sampleclienta', website: 'example.com', location: 'Chennai', services: ['Content', 'Video', 'Website'], monthly_fee: null, start_date: '2025-10-01', status: 'Active', notes: '', updated_at: new Date().toISOString() },
  ...([['Sample client B', null, 'Active', ['Content', 'Design']], ['Sample client C', null, 'Active', ['Meta Ads', 'Content', 'SEO']], ['Sample client D', null, 'Onboarding', ['Website']], ['Sample client E', null, 'Paused', ['Content']]] as const)
    .map(([name, fee, status, services]) => ({ id: nextId++, name, contact_person: '', phone: '', email: '', instagram: '', website: '', location: 'Chennai', services: [...services], monthly_fee: fee, start_date: '2026-02-01', status, notes: '', updated_at: new Date().toISOString() })),
]
// Two clients have a calendar already; the others start with none.
;([['Sample client A', 0, 3, ['Founder story', 'Festive offer', 'Behind the scenes', '5 tips carousel', 'Q&A stories']], ['Sample client C', 1, 6, []]] as Array<[string, number, number, string[]]>).forEach(([client_name, ahead, months, titles]) => {
  const n = new Date(), s = new Date(n.getFullYear(), n.getMonth() + ahead, 1), id = nextId++
  const at = (d: number) => s.getFullYear() + '-' + String(s.getMonth() + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0')
  calendars.push({ id, client_name, start_month: at(1), months, share_token: 'demo' + id, share_enabled: false })
  for (let m = 1; m <= months; m++) for (let w = 1; w <= 4; w++) ['Reel', 'Static', 'Reel', 'Carousel', 'Stories'].forEach((content_type, i) => {
    const title = m === 1 && w === 1 ? titles[i] || '' : ''
    calItems.push({ calendar_id: id, month_no: m, week_no: w, slot: i + 1, content_type, title, reel_date: null, post_date: title ? at(i + 2) : null, caption: '', notes: '', status: title ? 'Approved' : 'Planned' })
  })
})
const hrDocs: any[] = []
// Pay and other money (29_business_money.sql): all empty, so Business starts at ₹0.
const teamPay: any[] = []
const bizProjects: any[] = []
const bizInvoices: any[] = []
const businessMoney: any[] = []
const bizFees: Fee[] = []
const bizLock: any[] = []
const bizLog: any[] = []
const BIZ = ['team_pay', 'business_money', 'business_projects', 'business_invoices']
const logBiz = (source: string, action: string, was: any, now_is: any) => { if (BIZ.includes(source)) bizLog.unshift({ id: nextId++, source, item_id: (now_is || was).id, action, was, now_is, by_id: meId(), at: new Date().toISOString() }) }
const clientFee = (c: any) => { bizFees.splice(0, bizFees.length, ...syncFee([...bizFees], c, todayYmd().slice(0, 7))) }
const bizViewer = () => ['hi@shaffedits.com', 'adhi@shaffedits.com'].includes(me()?.email)
const driveFiles: any[] = []
const clientDrive: any[] = []
function table(name: string): any[] {
  if (name === 'drive_files') return driveFiles
  if (name === 'task_refs') { const ids = new Set(tasks.filter(sees).map((t) => t.id)); return taskRefs.filter((r) => ids.has(r.task_id)).sort((a, b) => a.id - b.id) }
  if (name === 'client_drive') return clientDrive
  if (name === 'proposals') return full(me()) ? proposals : []
  if (name === 'leads') return full(me()) ? leads : []
  if (name === 'hr_documents') return ['hi@shaffedits.com', 'adhi@shaffedits.com'].includes(me()?.email) ? hrDocs : []
  if (name === 'deleted_items') return full(me()) ? deleted : []
  if (name === 'task_changes') return taskChanges
  if (name === 'app_settings') return settings
  if (name === 'business_fees') return bizViewer() ? bizFees : []
  if (name === 'business_lock') return bizViewer() ? bizLock : []
  if (name === 'business_log') return bizViewer() ? bizLog : []
  if (name === 'team_pay') return bizViewer() ? teamPay : []
  if (name === 'business_projects') return bizViewer() ? bizProjects : []
  if (name === 'business_invoices') return bizViewer() ? bizInvoices : []
  if (name === 'business_money') return bizViewer() ? businessMoney : []
  if (name === 'clients') return full(me()) ? clients : []
  if (name === 'profiles') return full(me()) ? people : people.filter((p) => p.id === meId())
  if (name === 'tasks') return tasks.filter(sees)
  if (name === 'client_logos') return logos
  if (name === 'status_history') return history
  if (name === 'task_comments') { const ids = new Set(tasks.filter(sees).map((t) => t.id)); return comments.filter((c) => ids.has(c.task_id)) }
  if (name === 'member_invites') return full(me()) ? invites : []
  if (name === 'content_entries') return contentRows
  if (name === 'client_calendars') return calOwner() ? calendars : []
  if (name === 'calendar_items') return calOwner() ? calItems : []
  if (name === 'meetings') return full(me()) ? meetings : meetings.filter((m) => m.attendees.includes(meId()) || m.created_by === meId())
  if (name === 'leave_requests') return me()?.is_owner ? leaves : leaves.filter((x) => x.user_id === meId())
  if (name === 'attendance') return me()?.is_owner ? attendance : attendance.filter((x) => x.user_id === meId())
  if (name === 'attendance_status') return me()?.is_owner ? attStatus : attStatus.filter((x) => x.user_id === meId())
  if (name === 'member_sessions') return full(me()) ? sessions : sessions.filter((x) => x.user_id === meId())
  return []
}
// 30_loophole_fixes.sql: deleted things are kept, due-date moves are logged, and the Founder's settings.
const deleted: any[] = []
const taskChanges: any[] = []
const settings: any[] = []
const taskRefs: any[] = [] // 27_task_refs.sql
const store = (name: string) => (name === 'app_settings' ? settings : name === 'team_pay' ? teamPay : name === 'business_money' ? businessMoney : name === 'business_projects' ? bizProjects : name === 'business_invoices' ? bizInvoices : name === 'task_refs' ? taskRefs : name === 'hr_documents' ? hrDocs : name === 'drive_files' ? driveFiles : name === 'client_drive' ? clientDrive : name === 'leads' ? leads : name === 'clients' ? clients : name === 'proposals' ? proposals : name === 'meetings' ? meetings : name === 'content_entries' ? contentRows : name === 'client_calendars' ? calendars : name === 'calendar_items' ? calItems : name === 'profiles' ? people : name === 'tasks' ? tasks : name === 'task_comments' ? comments : invites)

function from(name: string) {
  let op = 'select'
  let patch: any = null
  let one = false
  const filt: Array<[string, any]> = []
  const cmp: Array<(x: any) => boolean> = []
  let cols = '', part: [number, number] | null = null
  const q: any = {
    select: (c = '') => { cols = c; return q }, order: () => q, limit: () => q, range: (a: number, b: number) => { part = [a, b]; return q },
    eq: (k: string, v: any) => { filt.push([k, v]); return q },
    is: (k: string, v: any) => { filt.push([k, v]); return q },
    gte: (k: string, v: any) => { cmp.push((x) => x[k] >= v); return q },
    lte: (k: string, v: any) => { cmp.push((x) => x[k] <= v); return q },
    in: (k: string, v: any[]) => { cmp.push((x) => v.includes(x[k])); return q },
    maybeSingle: () => { one = true; return q }, single: () => { one = true; return q },
    upsert: (rows: any) => {
      if (name === 'business_lock') { bizLock.splice(0, 1, rows); return q }
      if (name === 'app_settings') { const hit = settings.find((x) => x.key === rows.key); if (hit) Object.assign(hit, rows); else settings.push({ ...rows }); return q }
      if (name === 'client_drive') { const hit = clientDrive.find((x) => x.client_key === rows.client_key); if (hit) Object.assign(hit, rows); else clientDrive.push({ ...rows }); return q }
      if (name === 'client_logos') { if (OLD) { op = 'denied'; return q } const hit = logos.find((x) => x.client_key === rows.client_key); if (hit) Object.assign(hit, rows); else logos.push({ ...rows }); return q }
      if (!calOwner()) { op = 'denied'; return q }
      for (const r of rows) {
        const hit = calItems.find((x) => x.calendar_id === r.calendar_id && x.month_no === r.month_no && x.week_no === r.week_no && x.slot === r.slot)
        if (hit) Object.assign(hit, r); else calItems.push({ ...r })
      }
      return q
    },
    insert: (r: any) => { op = 'insert'; patch = r; return q },
    update: (p: any) => { op = 'update'; patch = p; return q },
    delete: () => { op = 'delete'; return q },
    then: (res: any, rej: any) => {
      let data: any
      if (OLD && name === 'tasks' && (/co_roles/.test(cols) || (patch && 'co_roles' in patch))) return Promise.resolve({ data: null, error: { code: '42703', message: 'column tasks.co_owner_ids does not exist' } }).then(res, rej)
      if (op === 'update' && patch && 'id' in patch) return Promise.resolve({ data: null, error: { code: '428C9', message: 'column "id" can only be updated to DEFAULT' } }).then(res, rej) // like the real database
      if (OLD && name === 'tasks' && (/delivery/.test(cols) || (patch && 'delivery' in patch))) return Promise.resolve({ data: null, error: { code: '42703', message: 'column tasks.delivery does not exist' } }).then(res, rej)
      if (OLD && name === 'task_refs') return Promise.resolve({ data: null, error: { code: '42P01', message: 'relation public.task_refs does not exist' } }).then(res, rej)
      if (OLD && (name === 'client_logos' || name === 'status_history' || (name === 'tasks' && (/label/.test(cols) || (patch && 'label' in patch))))) return Promise.resolve({ data: null, error: { code: '42703', message: name === 'tasks' ? 'column tasks.label does not exist' : 'relation public.' + name + ' does not exist' } }).then(res, rej)
      if (op === 'denied' || (op === 'insert' && CAL_TABLES.includes(name) && !calOwner())) {
        return Promise.resolve({ data: null, error: { message: 'new row violates row-level security policy' } }).then(res, rej)
      }
      if (op === 'insert') {
        const p = me()
        data = name === 'task_comments'
          ? { id: nextId++, author_id: p.id, author_name: p.full_name, created_at: new Date().toISOString(), ...patch }
          : name === 'member_invites' ? { created_at: new Date().toISOString(), ...patch }
            : name === 'drive_files' || name === 'task_refs' ? { id: nextId++, added_by: p.id, added_at: new Date().toISOString(), ...patch }
            : name === 'proposals' || name === 'clients' || name === 'leads' || name === 'hr_documents' ? { id: nextId++, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...patch }
            : { id: nextId++, created_by: p.id, created_at: new Date().toISOString(), done_on: null, notes: '', ...patch }
        if (name === 'business_money') {
          const same = (x: any) => x.type === 'client' && (data.project_id ? x.project_id === data.project_id : !x.project_id && x.client_id === data.client_id && (x.for_month || x.month) === (data.for_month || data.month))
          const paid = businessMoney.filter(same).reduce((t, x) => t + x.amount - x.gst + (x.waived || 0), 0)
          if (data.type === 'client' && data.paid_before !== undefined && Math.abs(paid - data.paid_before) > 0.01) return Promise.resolve({ data: null, error: { message: 'Money for this was recorded a moment ago, maybe on another device. Reload to see it' } }).then(res, rej)
          delete data.paid_before
        }
        store(name).unshift(data)
        logBiz(name, 'insert', null, { ...data })
        if (name === 'clients') clientFee(data)
      } else {
        const rows = table(name).filter((x) => filt.every(([k, v]) => x[k] === v) && cmp.every((f) => f(x)))
        // Like the database trigger: every status change is kept.
        if (op === 'update' && patch.status && (name === 'tasks' || name === 'content_entries')) rows.forEach((x) => { if (x.status !== patch.status) history.push({ id: nextId++, kind: name === 'tasks' ? 'task' : 'content', item_id: x.id, from_status: x.status, to_status: patch.status, changed_by: meId(), changed_at: new Date().toISOString() }) })
        if (op === 'update' && name === 'tasks') ((window as any).demoWrites ||= []).push(patch) // for checks
        if (op === 'update' && name === 'tasks' && patch.due) rows.forEach((x) => { if (x.title && x.due !== patch.due) taskChanges.push({ id: nextId++, task_id: x.id, field: 'due', was: x.due, now_is: patch.due, changed_by: meId(), changed_at: new Date().toISOString() }) })
        const was = rows.map((x) => ({ ...x }))
        if (op === 'update') rows.forEach((x) => Object.assign(x, patch, name === 'proposals' || name === 'clients' || name === 'leads' || name === 'hr_documents' ? { updated_at: new Date().toISOString() } : {}))
        if (op === 'delete') rows.forEach((x) => { const title = x.title || x.name || x.client || ''; if (title && ['tasks', 'content_entries', 'proposals', 'clients', 'leads', 'hr_documents'].includes(name)) deleted.unshift({ id: nextId++, source: name, title, row: x, restored_at: null, deleted_by: meId(), deleted_at: new Date().toISOString() }) })
        if (op === 'delete') { const s = store(name); rows.forEach((x) => s.splice(s.indexOf(x), 1)) }
        if (op !== 'select') rows.forEach((x, i) => logBiz(name, op, was[i], op === 'delete' ? null : { ...x }))
        if (op === 'update' && name === 'clients') rows.forEach(clientFee)
        if (op === 'delete' && name === 'tasks') rows.forEach((x) => { for (let i = taskRefs.length - 1; i >= 0; i--) if (taskRefs[i].task_id === x.id) taskRefs.splice(i, 1) })
        data = one ? rows[0] || null : part ? rows.slice(part[0], part[1] + 1) : rows
      }
      return Promise.resolve({ data, error: null }).then(res, rej)
    },
  }
  return q
}

export function createClient() {
  return {
    from,
    // Live updates: nothing changes behind your back in the demo.
    channel: () => { const c: any = { on: () => c, subscribe: () => c }; return c },
    removeChannel: async () => 'ok',
    functions: {
      invoke: async (_n: string, { body }: any) => {
        const p = me()
        if (!p) return { data: null, error: { message: 'Not signed in' } }
        if (body.action === 'auth_url') { gcalOn.add(p.id); return { data: { url: body.redirect_uri + '?code=demo&state=gcal' }, error: null } }
        if (body.action === 'connect') { gcalOn.add(p.id); return { data: { ok: true, email: p.email }, error: null } }
        if (body.action === 'drive_token') return { data: gcalOn.has(p.id) ? { ok: true, token: 'demo', expires_in: 3600 } : { ok: false, reason: 'not_connected' }, error: null }
        if (body.action === 'disconnect') { gcalOn.delete(p.id); return { data: { ok: true }, error: null } }
        if (body.action === 'sync') {
          const m = body.source === 'meeting' ? meetings.find((x) => x.id === body.id) : null
          if (m && m.with_meet) m.meet_link = 'https://meet.google.com/demo-' + m.id
          return { data: { ok: true, meet: m?.meet_link || '', results: [{ uid: p.id, ok: true }] }, error: null }
        }
        return { data: null, error: { message: 'Unknown action' } }
      },
    },
    rpc: async (fn: string, args: any = {}) => {
      const p = me()
      const token = () => Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)
      if ((fn === 'create_client_calendar' || fn === 'new_calendar_link' || fn === 'set_calendar_months') && !calOwner()) return { data: null, error: { message: 'Not allowed' } }
      if (fn === 'create_client_calendar') {
        const id = nextId++
        const months = args.p_months || 3
        calendars.push({ id, client_name: args.p_client.trim(), start_month: args.p_start, months, share_token: token(), share_enabled: false })
        for (let m = 1; m <= months; m++) for (let w = 1; w <= 4; w++) ['Reel', 'Static', 'Reel', 'Carousel', 'Stories'].forEach((type, i) =>
          calItems.push({ calendar_id: id, month_no: m, week_no: w, slot: i + 1, content_type: type, title: '', reel_date: null, post_date: null, caption: '', notes: '', status: 'Planned' }))
        return { data: id, error: null }
      }
      if (fn === 'set_calendar_months') {
        const c = calendars.find((x) => x.id === args.p_id)
        for (let i = calItems.length - 1; i >= 0; i--) if (calItems[i].calendar_id === c.id && calItems[i].month_no > args.p_months) calItems.splice(i, 1)
        for (let m = c.months + 1; m <= args.p_months; m++) for (let w = 1; w <= 4; w++) ['Reel', 'Static', 'Reel', 'Carousel', 'Stories'].forEach((type, i) =>
          calItems.push({ calendar_id: c.id, month_no: m, week_no: w, slot: i + 1, content_type: type, title: '', reel_date: null, post_date: null, caption: '', notes: '', status: 'Planned' }))
        c.months = args.p_months
        return { data: null, error: null }
      }
      if (fn === 'new_calendar_link') { const c = calendars.find((x) => x.id === args.p_id); c.share_token = token(); return { data: c.share_token, error: null } }
      if (fn === 'shared_calendar') {
        const c = calendars.find((x) => x.share_token === args.p_token && x.share_enabled)
        // Like the database: no ids, no reel dates on the client link.
        return { data: c ? { client_name: c.client_name, start_month: c.start_month, months: c.months, items: calItems.filter((i) => i.calendar_id === c.id).map(({ calendar_id: _c, reel_date: _r, id: _i, ...x }) => x) } : null, error: null }
      }
      if (fn === 'client_names') return { data: p ? clients.filter((c) => !c.hidden).map((c) => ({ name: c.name })) : [], error: null }
      if (fn === 'my_calendar') return { data: [{ connected: !!p && gcalOn.has(p.id), google_email: p && gcalOn.has(p.id) ? p.email : '' }], error: null }
      if (fn === 'calendar_connected_ids') return { data: gcalOn.list(), error: null }
      if (fn === 'session_start' && p) { const r = { id: nextId++, user_id: p.id, started_at: new Date().toISOString(), last_seen_at: new Date().toISOString(), ended_at: null, device: args.p_device || '' }; sessions.unshift(r); return { data: r.id, error: null } }
      if (fn === 'request_leave' && p) {
        const r = { id: nextId++, user_id: p.id, leave_type: args.p_type, start_date: args.p_start, end_date: args.p_end, reason: args.p_reason, status: 'Pending', decided_at: null, decision_note: '', created_at: new Date().toISOString() }
        if (leaves.some((x) => x.user_id === p.id && ['Pending', 'Approved'].includes(x.status) && x.start_date <= r.end_date && x.end_date >= r.start_date)) return { data: null, error: { message: 'You already have leave on some of these dates' } }
        leaves.unshift(r); return { data: r, error: null }
      }
      if (fn === 'cancel_leave' && p) { const r = leaves.find((x) => x.id === args.p_id && x.user_id === p.id && (x.status === 'Pending' || (x.status === 'Approved' && x.start_date > todayYmd()))); if (r) r.status = 'Cancelled'; return { data: null, error: null } }
      if (fn === 'decide_leave' && p) {
        if (!p.is_owner) return { data: null, error: { message: 'Only the Founder can approve leave' } }
        const r = leaves.find((x) => x.id === args.p_id && x.status !== 'Cancelled' && x.status !== (args.p_approve ? 'Approved' : 'Denied'))
        if (!r) return { data: null, error: { message: 'This request was already decided or withdrawn' } }
        r.status = args.p_approve ? 'Approved' : 'Denied'; r.decided_at = new Date().toISOString(); r.decision_note = args.p_note || ''
        return { data: r, error: null }
      }
      if (fn === 'restore_deleted') { const d = deleted.find((x) => x.id === args.p_id); store(d.source).unshift(d.row); d.restored_at = new Date().toISOString(); return { data: null, error: null } }
      if (fn === 'fix_punch_out') {
        if (!p?.is_owner) return { data: null, error: { message: 'Only the Founder can correct attendance' } }
        const r = attendance.find((x) => x.id === args.p_id)
        if (args.p_out < r.punch_in) return { data: null, error: { message: 'Pick a time after they punched in, on the same day' } }
        r.punch_out = args.p_out; r.fixed_by = p.id
        for (let i = attStatus.length - 1; i >= 0; i--) if (attStatus[i].attendance_id === r.id && attStatus[i].started_at >= args.p_out) attStatus.splice(i, 1)
        const last = attStatus.filter((x) => x.attendance_id === r.id).pop(); if (last) last.ended_at = args.p_out
        return { data: null, error: null }
      }
      if (fn === 'auto_punch_out') {
        for (const r of attendance.filter((x) => !x.punch_out)) {
          const cut = new Date(r.day + 'T18:30:00'), eod = new Date(r.day + 'T00:00:00'); eod.setDate(eod.getDate() + 1)
          const pin = new Date(r.punch_in)
          const at = pin < cut ? cut : eod
          if (Date.now() < at.getTime()) continue
          r.punch_out = at.toISOString(); r.auto_out = true
          attStatus.filter((x) => x.attendance_id === r.id && !x.ended_at).forEach((x) => { x.ended_at = new Date(Math.max(at.getTime(), new Date(x.started_at).getTime())).toISOString() })
        }
        return { data: 0, error: null }
      }
      if (fn === 'punch_in' && p) {
        let r = attendance.find((x) => x.user_id === p.id && !x.punch_out)
        if (!r) {
          r = { id: nextId++, user_id: p.id, day: todayYmd(), punch_in: new Date().toISOString(), punch_out: null }
          attendance.push(r)
          attStatus.push({ id: nextId++, attendance_id: r.id, user_id: p.id, status: 'Working', started_at: r.punch_in, ended_at: null })
        }
        return { data: r, error: null }
      }
      if ((fn === 'punch_out' || fn === 'set_work_status') && p) {
        const now = new Date().toISOString()
        const r = attendance.find((x) => x.user_id === p.id && !x.punch_out)
        if (!r) return { data: null, error: fn === 'set_work_status' ? { message: 'Punch in first' } : null }
        attStatus.filter((x) => x.user_id === p.id && !x.ended_at).forEach((x) => { x.ended_at = now })
        if (fn === 'punch_out') r.punch_out = now
        else attStatus.push({ id: nextId++, attendance_id: r.id, user_id: p.id, status: args.p_status, started_at: now, ended_at: null })
        return { data: r, error: null }
      }
      if (fn === 'session_ping' || fn === 'session_end') {
        const r = sessions.find((x) => x.id === args.p_id)
        if (r) { r.last_seen_at = new Date().toISOString(); if (fn === 'session_end') r.ended_at = r.last_seen_at }
        return { data: null, error: null }
      }
      return {
      data: fn === 'team_directory' && me() ? people.filter((p) => p.status === 'approved' && !p.is_owner).map((p) => ({ id: p.id, full_name: p.full_name, role_title: p.role_title })) : [],
      error: null,
      }
    },
    auth: {
      // Two-step sign-in: any 6 digits work in the demo.
      mfa: {
        getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: 'aal1', nextLevel: 'aal1' }, error: null }),
        listFactors: async () => ({ data: { all: [], totp: [] }, error: null }),
        enroll: async () => ({ data: { id: 'f1', totp: { qr_code: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg"/>', secret: 'DEMO KEY', uri: 'otpauth://totp/demo' } }, error: null }),
        challengeAndVerify: async () => ({ data: {}, error: null }), unenroll: async () => ({ data: {}, error: null }),
      },
      refreshSession: async () => ({ data: {}, error: null }),
      getSession: async () => ({ data: { session: session() } }),
      onAuthStateChange: (cb: any) => { listeners.push(cb); return { data: { subscription: { unsubscribe() {} } } } },
      signInWithPassword: async ({ email }: any) => {
        const p = people.find((x) => x.email === String(email).toLowerCase() || x.id === String(email).split('@')[0].toLowerCase())
        if (!p) return { error: { status: 400, message: 'Invalid login credentials' } }
        sessionStorage.setItem(KEY, p.id)
        sessionStorage.removeItem(KEY + '-out')
        return { data: { session: session() }, error: null }
      },
      signOut: async () => { sessionStorage.removeItem(KEY); sessionStorage.setItem(KEY + '-out', '1'); return { error: null } },
      signUp: async () => ({ data: { user: { identities: [{}] }, session: null }, error: null }),
      signInWithOAuth: async () => ({ error: { message: 'Google sign-in is not enabled in demo mode' } }),
      resetPasswordForEmail: async () => ({ error: null }),
      updateUser: async () => ({ error: null }),
    },
  }
}
