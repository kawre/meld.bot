import { Easing } from 'react-native-reanimated'
import { motion } from '../../src/design/tokens'

// The same curves as on the computer; the last three are named after CSS.
export const ease = Easing.bezier(...motion.ease)
export const opening = { duration: motion.open.duration, easing: Easing.bezier(...motion.open.curve) }
export const arriving = { duration: motion.arrive.duration, easing: ease }
export const easeIn = Easing.bezier(0.42, 0, 1, 1)
export const easeOut = Easing.bezier(0, 0, 0.58, 1)
export const easeInOut = Easing.bezier(0.42, 0, 0.58, 1)
