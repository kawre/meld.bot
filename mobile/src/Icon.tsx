import { SymbolView, type SymbolViewProps } from 'expo-symbols'
import { useWindowDimensions } from 'react-native'
import { colors } from './theme'

/** SF Symbols na iPhonie, a na Androidzie ich odpowiedniki z Material Symbols. */
const names = {
  chevronDown: { ios: 'chevron.down', android: 'keyboard_arrow_down', web: 'keyboard_arrow_down' },
  chevronRight: { ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' },
  close: { ios: 'xmark', android: 'close', web: 'close' },
  file: { ios: 'doc.text', android: 'description', web: 'description' },
  plus: { ios: 'plus', android: 'add', web: 'add' },
  retry: { ios: 'arrow.clockwise', android: 'refresh', web: 'refresh' },
  search: { ios: 'magnifyingglass', android: 'search', web: 'search' },
  send: { ios: 'arrow.up', android: 'arrow_upward', web: 'arrow_upward' },
  star: { ios: 'star.fill', android: 'star', web: 'star' },
  stop: { ios: 'stop.fill', android: 'stop', web: 'stop' },
  trash: { ios: 'trash.fill', android: 'delete', web: 'delete' },
} satisfies Record<string, SymbolViewProps['name']>

type Props = { name: keyof typeof names; size: number; color?: string; bold?: boolean; /** Nie rośnie z tekstem. */ fixed?: boolean }

export function Icon({ name, size, color = colors.ink, bold = false, fixed = false }: Props) {
  const { fontScale } = useWindowDimensions()
  const scaled = fixed ? size : size * Math.min(fontScale, 1.4)
  return (
    <SymbolView
      name={names[name]}
      size={scaled}
      tintColor={color}
      weight={{ ios: bold ? 'bold' : 'semibold' } as SymbolViewProps['weight']}
      style={{ width: scaled, height: scaled }}
    />
  )
}
