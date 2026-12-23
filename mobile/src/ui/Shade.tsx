import { StyleSheet, View } from 'react-native'
import { fade } from '../../../src/design/tokens'
import { colors } from '../theme'

const paper = (alpha: number) => fade(colors.paper, alpha)

/** Treść gaśnie ku krawędzi ekranu, więc nie miesza się z zegarem ani przyciskami. Bez wysokości zajmuje całe miejsce. */
export function Shade({ height, at = 'top' }: { height?: number; /** `title` gaśnie mocniej, bo na nim leży nazwa ekranu. */ at?: 'top' | 'title' | 'bottom' }) {
  return <View style={[styles.root, height === undefined ? styles.fill : { height }, styles[at]]} pointerEvents="none" />
}

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    left: 0,
    right: 0,
  },
  fill: { height: '100%' },
  top: { top: 0, backgroundImage: `linear-gradient(to bottom, ${paper(0.92)}, ${paper(0.7)} 55%, ${paper(0)})` },
  title: { top: 0, backgroundImage: `linear-gradient(to bottom, ${paper(0.94)}, ${paper(0.86)} 75%, ${paper(0)})` },
  bottom: { bottom: 0, backgroundImage: `linear-gradient(to bottom, ${paper(0)}, ${paper(0.9)})` },
})
