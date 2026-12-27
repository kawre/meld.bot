import { StyleSheet, View } from 'react-native'
import { fade } from '../../../src/design/tokens'
import { colors } from '../theme'

const gradient = (color: string, start: number, middle: number, stop: number) =>
  `linear-gradient(to bottom, ${fade(color, start)}, ${fade(color, middle)} ${stop}%, ${fade(color, 0)})`

/** Content fades towards the edge of the screen, so it does not mix with the clock or buttons. Without a height it takes all the space. */
export function Shade({ height, at = 'top', canvas }: { canvas?: boolean; height?: number; /** `title` fades more strongly, because the screen name lies on it. */ at?: 'top' | 'title' | 'bottom' }) {
  return <View style={[styles.root, height === undefined ? styles.fill : { height }, styles[at], canvas && styles.canvas]} pointerEvents="none" />
}

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    left: 0,
    right: 0,
  },
  fill: { height: '100%' },
  top: { top: 0, backgroundImage: gradient(colors.paper, 0.92, 0.7, 55) },
  title: { top: 0, backgroundImage: gradient(colors.paper, 0.94, 0.86, 75) },
  canvas: { backgroundImage: gradient(colors.canvas, 0.98, 0.9, 75) },
  bottom: { bottom: 0, backgroundImage: `linear-gradient(to bottom, ${fade(colors.canvas, 0)}, ${fade(colors.canvas, 0.98)} 75%)` },
})
