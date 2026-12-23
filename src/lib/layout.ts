import * as core from '../../core/layout.js'
import { t } from '../i18n/index.ts'
import type { AgentId } from './agents'

export { addGroup, cleanName, editGroup, LOOSE, looseLast, move, moveGroup, placeOf, removeGroup, sectionsOf, shift, shiftGroup, togglePin } from '../../core/layout.js'
export type { Group, Layout, Place, Section } from '../../core/layout.js'

/** Fits a saved layout to the current team, with the default group named in the language of the device. */
export const arrange = (saved: unknown, team: AgentId[], lead?: AgentId) => core.arrange(saved, team, lead, t('No group'))
