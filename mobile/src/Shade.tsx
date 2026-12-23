import { StyleSheet, View } from 'react-native'

/** Treść gaśnie ku górnej krawędzi ekranu, więc nie miesza się z zegarem ani przyciskami. */
export function Shade({ height }: { height: number }) {
  return <View style={[styles.root, { height }]} pointerEvents="none" />
}

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    backgroundImage: 'linear-gradient(to bottom, rgba(18, 18, 18, 0.92), rgba(18, 18, 18, 0.7) 55%, rgba(18, 18, 18, 0))',
  },
})
