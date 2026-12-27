import { addAttachments, type Picked } from '../../src/lib/pdf.ts'
import type { Session } from './session.ts'

export function selectAttachments(read: () => Session | null, field: Parameters<typeof addAttachments>[1]) {
  const opened = read()
  return async (pick: () => Promise<Picked[]>) => {
    if (!opened || read() !== opened) return
    const picked = await pick()
    if (read() === opened) await addAttachments(picked, field, opened.connection)
  }
}
