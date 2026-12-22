import { Image, Pressable, StyleSheet, View } from 'react-native'
import type { Attachment } from '../../src/types'
import { Icon } from './Icon'
import { Label } from './Label'
import { colors } from './theme'

/** Załączniki: miniatury zdjęć i nazwy plików. `onRemove` tylko przed wysłaniem. */
export function Files({ files, size, onRemove }: { files: Attachment[]; size: number; onRemove?(index: number): void }) {
  return files.map(({ name, kind, data }, index) => (
    <View key={index}>
      {kind === 'image' ? (
        <Image source={{ uri: data }} accessible accessibilityLabel={name} style={[styles.item, { width: size, height: size }]} />
      ) : (
        <View style={[styles.item, styles.file, onRemove && { height: size }]}>
          <Icon name="file" size={16} color={colors.muted} />
          <Label kind="subheadline" numberOfLines={1} style={styles.name}>{name}</Label>
        </View>
      )}
      {onRemove && (
        <Pressable accessibilityRole="button" accessibilityLabel={`Usuń plik ${name}`} hitSlop={10} style={styles.remove} onPress={() => onRemove(index)}>
          <Icon name="close" size={10} color={colors.paper} bold />
        </Pressable>
      )}
    </View>
  ))
}

const styles = StyleSheet.create({
  item: { borderRadius: 16, borderCurve: 'continuous', backgroundColor: colors.pressed },
  file: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, maxWidth: 240, paddingHorizontal: 14 },
  name: { flexShrink: 1 },
  remove: { position: 'absolute', top: 5, right: 5, width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.ink },
})
