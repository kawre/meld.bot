import { bloub } from './bloub'
import { jelly } from './bloub/jelly'
import { style } from './style'

// The only place where the agents' look is chosen.
export const skin = { flat: bloub, jelly }[style]
export { default as notificationIcon } from './bloub/notification.ts'
