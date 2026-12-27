import { Image, StyleSheet, View } from 'react-native'
import { t } from '../../src/i18n'
import type { Attachment } from '../../src/types'
import { PdfCard } from './PdfCard'
import { Icon } from './ui/Icon'
import { Label } from './ui/Label'
import { Press } from './ui/Press'
import { colors } from './theme'

/** Attachments: photo thumbnails, PDF cards and file names. `onRemove` only before sending. */
export function Files({ files, size, onRemove }: { files: Attachment[]; size: number; onRemove?(index: number): void }) {
  return files.map((file, index) => {
    const { name, kind, data } = file
    return (
    <View key={index}>
      {kind === 'image' ? (
        <Image source={{ uri: data }} accessible accessibilityLabel={name} style={[styles.item, { width: size, height: size }]} />
      ) : kind === 'pdf' || file.pending ? (
        <PdfCard file={file} height={onRemove && size} removable={Boolean(onRemove)} />
      ) : (
        <View style={[styles.item, styles.file, onRemove && { height: size, paddingRight: 46 }]}>
          <Icon name="file" size={22} color={colors.tint} />
          <Label kind="subheadline" numberOfLines={2} style={styles.name}>{name}</Label>
        </View>
      )}
      {onRemove && (
        <Press label={t('Remove file {name}', { name })} style={styles.remove} onPress={() => onRemove(index)}>
          <View style={styles.dismiss}><Icon name="close" size={12} fixed color={colors.raised} bold /></View>
        </Press>
      )}
    </View>
    )
  })
}

const styles = StyleSheet.create({
  item: { borderRadius: 16, borderCurve: 'continuous', backgroundColor: colors.fill },
  file: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, maxWidth: 230, paddingHorizontal: 14 },
  name: { flexShrink: 1, fontWeight: '500' },
  remove: { position: 'absolute', top: 0, right: 0, width: 44, height: 44, alignItems: 'flex-end', padding: 5 },
  dismiss: { width: 23, height: 23, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.ink },
})
