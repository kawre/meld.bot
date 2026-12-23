import { SymbolView, type SymbolViewProps } from 'expo-symbols'
import { useWindowDimensions } from 'react-native'
import type { IconName as AnyIcon } from '../../../src/design/icons'
import { barIcon, round } from '../../../src/design/tokens'
import { colors, isIOS } from '../theme'

type Platforms = Extract<SymbolViewProps['name'], object>
const both = <Ios extends Platforms['ios'], Android extends NonNullable<Platforms['android']>>(ios: Ios, android: Android) =>
  ({ ios, android, web: android })

/** SF Symbols na iPhonie, a na Androidzie ich odpowiedniki z Material Symbols. */
const glyphs = {
  back: both('chevron.left', 'arrow_back'),
  close: both('xmark', 'close'),
  aside: both('sidebar.right', 'dock_to_left'),
  chevronDown: both('chevron.down', 'keyboard_arrow_down'),
  chevronRight: both('chevron.right', 'chevron_right'),
  chats: both('bubble.left.and.bubble.right', 'forum'),
  newChat: both('square.and.pencil', 'edit_square'),
  send: both('arrow.up', 'arrow_upward'),
  stop: both('stop.fill', 'stop'),
  file: both('doc.text', 'description'),
  copy: both('doc.on.doc', 'content_copy'),
  retry: both('arrow.clockwise', 'refresh'),
  share: both('square.and.arrow.up', 'ios_share'),
  check: both('checkmark', 'check'),
  clock: both('clock', 'history'),
  star: both('star.fill', 'star'),
  moveToGroup: both('folder', 'folder'),
  addGroup: both('folder.badge.plus', 'create_new_folder'),
  leaveGroup: both('folder.badge.minus', 'folder_off'),
  pin: both('pin', 'keep'),
  unpin: both('pin.slash', 'keep_off'),
  server: both('cloud', 'cloud'),
  qr: both('qrcode.viewfinder', 'qr_code_scanner'),
  add: both('plus', 'add'),
  search: both('magnifyingglass', 'search'),
  filter: both('line.3.horizontal.decrease', 'filter_list'),
  edit: both('pencil', 'edit'),
  grip: both('line.3.horizontal', 'drag_handle'),
  rename: both('pencil', 'edit'),
  remove: both('trash', 'delete'),
} satisfies Partial<Record<AnyIcon, Platforms>>

export type IconName = keyof typeof glyphs
/** Nazwa dla menu i pasków, które na iPhonie rysuje system. */
export const symbolOf = (name: IconName) => glyphs[name].ios

type Props = { name: IconName; size: number; color?: string; bold?: boolean; /** Nie rośnie z tekstem. */ fixed?: boolean }

export function Icon({ name, size, color = colors.ink, bold = false, fixed = false }: Props) {
  const { fontScale } = useWindowDimensions()
  const scaled = fixed ? size : size * Math.min(fontScale, 1.4)
  return (
    <SymbolView
      name={glyphs[name]}
      size={scaled}
      tintColor={color}
      weight={{ ios: bold ? 'bold' : 'semibold' } as SymbolViewProps['weight']}
      style={{ width: scaled, height: scaled }}
    />
  )
}

/** Tym pismem expo-symbols rysuje symbol, gdy nie dopasowuje go do pola. */
const DRAWN = 14

/** Ikona dokładnie taka, jaką system rysuje w górnym pasku. */
export function BarIcon({ name }: { name: IconName }) {
  const size = round.float.icon
  if (!isIOS) return <SymbolView name={glyphs[name]} size={size} tintColor={colors.ink} />
  // System nie wpisuje ikon w kwadrat, tylko rysuje je pismem, więc lupa i filtr mają różne wymiary.
  return (
    <SymbolView
      name={glyphs[name]}
      size={size}
      scale="large"
      weight={{ ios: 'medium' } as SymbolViewProps['weight']}
      resizeMode="center"
      tintColor={colors.ink}
      style={{ width: size, height: size, transform: [{ scale: barIcon / DRAWN }] }}
    />
  )
}
