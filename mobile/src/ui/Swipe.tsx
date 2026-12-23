import { type ReactNode, useRef } from 'react'
import { StyleSheet } from 'react-native'
import Swipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable'
import { colors } from '../theme'
import { Icon } from './Icon'
import { Label } from './Label'
import { Press } from './Press'

/** Jak na iPhonie, odsłonięty jest najwyżej jeden wiersz. */
let revealed: SwipeableMethods | null = null

/** Wiersz, który po przesunięciu w lewo odsłania „Usuń”. */
export function Swipe({ onDelete, children }: { onDelete(): void; children: ReactNode }) {
  const row = useRef<SwipeableMethods>(null)
  return (
    <Swipeable
      ref={row}
      overshootRight={false}
      rightThreshold={36}
      dragOffsetFromRight={-16}
      onSwipeableWillOpen={() => {
        if (revealed !== row.current) revealed?.close()
        revealed = row.current
      }}
      onSwipeableWillClose={() => {
        if (revealed === row.current) revealed = null
      }}
      renderRightActions={(_progress, _translation, { close }) => (
        <Press
          label="Usuń rozmowę"
          style={styles.remove}
          onPress={() => {
            close()
            onDelete()
          }}
        >
          <Icon name="remove" size={20} />
          <Label kind="caption1" maxFontSizeMultiplier={1.4}>Usuń</Label>
        </Press>
      )}
    >
      {children}
    </Swipeable>
  )
}

const styles = StyleSheet.create({
  remove: { width: 82, alignItems: 'center', justifyContent: 'center', gap: 4, backgroundColor: colors.danger },
})
