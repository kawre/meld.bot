import { Easing } from 'react-native-reanimated'

// Krzywe CSS z animacji w src/styles.css i src/skin/bloub/bloub.css.
export const ease = Easing.bezier(0.3, 0.8, 0.3, 1)
export const easeIn = Easing.bezier(0.42, 0, 1, 1)
export const easeOut = Easing.bezier(0, 0, 0.58, 1)
export const easeInOut = Easing.bezier(0.42, 0, 0.58, 1)
