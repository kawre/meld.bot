import { Easing } from 'react-native-reanimated'
import { motion } from '../../src/design/tokens'

// Te same krzywe co na komputerze; trzy ostatnie to nazwy z CSS.
export const ease = Easing.bezier(...motion.ease)
export const opening = { duration: motion.open.duration, easing: Easing.bezier(...motion.open.curve) }
export const easeIn = Easing.bezier(0.42, 0, 1, 1)
export const easeOut = Easing.bezier(0, 0, 0.58, 1)
export const easeInOut = Easing.bezier(0.42, 0, 0.58, 1)
