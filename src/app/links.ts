// Lead → Proposal → Pro forma (becomes a client) → Final invoice: who each proposal and invoice belongs to.
// The link is kept in the proposal's and the invoice's own data (`who`), by id, so renaming somebody breaks nothing.
// Older ones without a link are only suggested, by name, phone or email, until someone confirms.
import { saveBill, type Bill } from './billData'
import { addClient, blankClient, clientKey, listClients, saveClient, type Client, type ClientFields } from './clientData'
import { listLeads, saveLead, type Lead } from './leadData'
import { iso } from './lib'
import { listProposals, saveProposal, type Proposal } from './proposalData'

export interface Who { lead?: number; client?: number }
/** Contact details filled in from the lead or client; they can be changed for one proposal. */
export interface Contact { phone: string; email: string; address: string; gstin: string }
export const noContact = (): Contact => ({ phone: '', email: '', address: '', gstin: '' })

export interface People { leads: Lead[]; clients: Client[] }
export const loadPeople = async (): Promise<People> => { const [leads, clients] = await Promise.all([listLeads(), listClients()]); return { leads, clients } }

/** Somebody a proposal can be for. A lead that became a client is offered once, as the client. */
export interface Person extends Contact { kind: 'Lead' | 'Client'; id: number; name: string; who: Who; sub: string }
const contactOf = (x: Contact): Contact => ({ phone: x.phone, email: x.email, address: x.address, gstin: x.gstin })
export const clientOfLead = (l: Lead, clients: Client[]) => clients.find((c) => c.id === l.client_id && !c.hidden)
export function peopleList({ leads, clients }: People): Person[] {
  return [
    ...leads.filter((l) => !clientOfLead(l, clients)).map((l): Person => ({ kind: 'Lead', id: l.id, name: l.name, who: { lead: l.id }, sub: [l.contact_person, l.phone, l.stage].filter(Boolean).join(' · '), ...contactOf(l) })),
    ...clients.filter((c) => !c.hidden).map((c): Person => {
      const l = leads.find((x) => x.client_id === c.id)
      return { kind: 'Client', id: c.id, name: c.name, who: { client: c.id, ...(l ? { lead: l.id } : {}) }, sub: [c.contact_person, c.phone].filter(Boolean).join(' · '), ...contactOf(c) }
    }),
  ].sort((a, b) => a.name.localeCompare(b.name))
}

/** The person a link points at now: a lead that became a client since then is that client. Nothing when both were deleted. */
export function personOf(who: Who | undefined, people: People): Person | undefined {
  if (!who) return undefined
  const all = peopleList(people), lead = people.leads.find((l) => l.id === who.lead)
  const client = all.find((x) => x.kind === 'Client' && (x.id === who.client || (!!lead && x.id === lead.client_id)))
  return client || all.find((x) => x.kind === 'Lead' && x.id === who.lead)
}

// ---- matching ----
const nameKey = (s: string) => clientKey(s).replace(/ \(copy\)$/, '')
/** The last 10 digits, so +91 98765 43210 and 098765 43210 are the same phone. */
const phoneKey = (s: string) => { const d = s.replace(/\D/g, ''); return d.length >= 8 ? d.slice(-10) : '' }
const mailKey = (s: string) => s.trim().toLowerCase()
type Said = { name: string } & Partial<Contact>
/** Why two records look like the same person; '' when they do not. */
export function sameAs(a: Said, b: Said): string {
  const eq = (f: (s: string) => string, x = '', y = '') => !!f(x) && f(x) === f(y)
  return eq(phoneKey, a.phone, b.phone) ? 'same phone' : eq(mailKey, a.email, b.email) ? 'same email' : eq(nameKey, a.name, b.name) ? 'same name' : ''
}
export const sameName = (a: string, b: string) => nameKey(a) === nameKey(b)
export const matches = (x: Said, people: People) => peopleList(people).map((p) => ({ p, why: sameAs(x, p) })).filter((m) => m.why)

// ---- everything for one lead or client ----
export const saidBy = (p: Proposal): Said => ({ name: p.client, ...p.data.to })
export const whoOfBill = (b: Bill, proposals: Proposal[]): Who | undefined => b.data.who || proposals.find((p) => p.id === b.proposal_id)?.data.who
export interface Maybe<T> { x: T; why: string }
export interface Papers { proposals: Proposal[]; bills: Bill[]; maybeProposals: Maybe<Proposal>[]; maybeBills: Maybe<Bill>[] }
export function papersOf(me: Person, people: People, proposals: Proposal[], bills: Bill[]): Papers {
  const mine = (w: Who | undefined) => { const p = personOf(w, people); return p ? (p.kind === me.kind && p.id === me.id ? 'yes' : 'no') : '' }
  const out: Papers = { proposals: [], bills: [], maybeProposals: [], maybeBills: [] }
  for (const p of proposals) {
    const m = mine(p.data.who), why = m ? '' : sameAs(saidBy(p), me)
    if (m === 'yes') out.proposals.push(p); else if (why) out.maybeProposals.push({ x: p, why })
  }
  for (const b of bills) {
    const m = mine(whoOfBill(b, proposals)), why = m ? '' : sameAs({ name: b.client }, me)
    if (m === 'yes') out.bills.push(b)
    // An invoice follows its proposal, so it is only asked about when that one is not.
    else if (why && !out.maybeProposals.some((q) => q.x.id === b.proposal_id)) out.maybeBills.push({ x: b, why })
  }
  return out
}

/** Link proposals and invoices to somebody. Reads them again first, so nothing typed since is lost. */
export async function linkProposal(id: number, who: Who): Promise<Proposal | undefined> {
  const p = (await listProposals()).find((x) => x.id === id)
  if (!p) return undefined
  const data = { ...p.data, who }
  return { ...p, data, updated_at: await saveProposal(id, data) }
}
export const linkBill = (b: Bill, who: Who): Promise<Bill> => saveBill(b, { data: { ...b.data, who } })

// ---- lead to client ----
/** Make a lead a client, or find the client it already is. The lead stays, marked Won and pointing at the client. */
export async function leadToClient(l: Lead, more: Partial<ClientFields> = {}): Promise<{ client: Client; lead: Lead; isNew: boolean }> {
  const clients = await listClients()
  const { client, isNew } = clientOfLead(l, clients) ? { client: clientOfLead(l, clients)!, isNew: false } : await clientNamed(l.name, {
    contact_person: l.contact_person, phone: l.phone, email: l.email, instagram: l.instagram, website: l.website, location: l.location, services: l.services, notes: l.notes,
    ...more, address: l.address || more.address || '', gstin: l.gstin || more.gstin || '',
  }, clients)
  const lead = l.stage === 'Won' && l.client_id === client.id ? l : await saveLead(l.id, { ...l, stage: 'Won', client_id: client.id })
  return { client, lead, isNew }
}
/** The client with this name, or a new one. A deleted one comes back instead of being made twice. */
export async function clientNamed(name: string, f: Partial<ClientFields>, clients: Client[]): Promise<{ client: Client; isNew: boolean }> {
  const old = clients.find((c) => clientKey(c.name) === clientKey(name))
  if (old && !old.hidden) return { client: old, isNew: false }
  const fields = { ...blankClient(name.trim()), status: 'Onboarding', start_date: iso(0), ...f }
  return { client: old ? await saveClient(old.id, fields) : await addClient(fields), isNew: true }
}
