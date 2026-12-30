import type { Text } from '../i18n/index.ts'
import type { Access } from '../types.ts'

export const modes: { mode: Access; name: Text; about: Text }[] = [
  { mode: 'ask', name: 'Ask about everything', about: 'Every action that changes something or reaches outside waits for your yes.' },
  { mode: 'normal', name: 'Usual permissions', about: 'Meld Bot asks before risky steps, such as commands on your computer or changes in your apps.' },
  { mode: 'full', name: 'Full access', about: 'Nothing waits for your yes. You still see every action here.' },
]
const rank = (mode: Access) => modes.findIndex((one) => one.mode === mode)
export const nameOfMode = (mode: Access) => modes[rank(mode)].name
export const isWider = (next: Access, before: Access) => rank(next) > rank(before)
