import { type ReactNode, useRef } from 'react'
import { StyleSheet } from 'react-native'
import Swipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable'
import { t } from '../../../src/i18n'
import { colors } from '../theme'
import { Icon } from './Icon'
import { Label } from './Label'
import { Press } from './Press'

/** As on iPhone, at most one row is uncovered. */
let revealed: SwipeableMethods | null = null

/** A row that uncovers "Delete" when swiped left. */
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
          label={t('Delete chat')}
          style={styles.remove}
          onPress={() => {
            close()
            onDelete()
          }}
        >
          <Icon name="remove" size={20} color={colors.paper} />
          <Label kind="caption1" style={styles.label} maxFontSizeMultiplier={1.4}>{t('Delete')}</Label>
        </Press>
      )}
    >
      {children}
    </Swipeable>
  )
}

const styles = StyleSheet.create({
  label: { color: colors.paper, fontWeight: '600' },
  remove: { width: 82, alignItems: 'center', justifyContent: 'center', gap: 4, backgroundColor: colors.danger },
})
