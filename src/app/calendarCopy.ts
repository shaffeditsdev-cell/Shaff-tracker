// Posts that come from a copywriting task show the copy itself: one text, seen and edited in both places.
import type { CalItem } from '../calendar'
import type { ContentEntry } from '../types'
import { IDEAS_MARK, isFinalCopy } from './lib'

type Copy = Pick<ContentEntry, 'id' | 'kind' | 'title' | 'format' | 'body' | 'status'>
/** What the client reads: the copy without the team's notes from the idea. */
export const clientText = (body: string) => body.split(IDEAS_MARK)[0].trim()

/** Fills in each linked post from its copy. forClient: text that is not approved yet is left out. */
export function withCopy(items: CalItem[], content: Copy[], forClient = false): CalItem[] {
  const byId = new Map(content.filter((c) => c.kind === 'copy').map((c) => [c.id, c]))
  return items.map((i) => {
    const c = i.content_id ? byId.get(i.content_id) : undefined
    if (!c) return i
    const own = i.task_id ? {} : { title: c.title.trim() || i.title, content_type: c.format === 'Story' ? 'Stories' : c.format }
    return { ...i, ...own, copy: forClient && !isFinalCopy(c.status) ? '' : clientText(c.body), copy_status: c.status }
  })
}
