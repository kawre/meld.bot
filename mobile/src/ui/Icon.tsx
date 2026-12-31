import { SymbolView, type SymbolViewProps } from 'expo-symbols'
import { useWindowDimensions } from 'react-native'
import type { IconName as AnyIcon } from '../../../src/design/icons'
import { barIcon, round } from '../../../src/design/tokens'
import { colors, isIOS } from '../theme'

type Platforms = Extract<SymbolViewProps['name'], object>
const both = <Ios extends Platforms['ios'], Android extends NonNullable<Platforms['android']>>(ios: Ios, android: Android) =>
  ({ ios, android, web: android })

/** SF Symbols on iPhone, and their Material Symbols counterparts on Android. */
const glyphs = {
  back: both('chevron.left', 'arrow_back'),
  close: both('xmark', 'close'),
  aside: both('sidebar.right', 'dock_to_left'),
  chevronDown: both('chevron.down', 'keyboard_arrow_down'),
  chevronUp: both('chevron.up', 'keyboard_arrow_up'),
  chevronLeft: both('chevron.left', 'chevron_left'),
  chevronRight: both('chevron.right', 'chevron_right'),
  chats: both('bubble.left.and.bubble.right', 'forum'),
  newChat: both('square.and.pencil', 'edit_square'),
  acceptSuggestion: both('arrow.right.to.line', 'keyboard_tab'),
  send: both('arrow.up', 'arrow_upward'),
  stop: both('stop.fill', 'stop'),
  file: both('doc.text', 'description'),
  mic: both('mic', 'mic'),
  speaker: both('speaker.wave.2', 'volume_up'),
  branch: both('arrow.triangle.branch', 'fork_right'),
  react: both('face.smiling', 'add_reaction'),
  tasks: both('checklist', 'checklist'),
  cancelled: both('stop.circle', 'stop_circle'),
  browser: both('globe', 'language'),
  command: both('terminal', 'terminal'),
  skill: both('book', 'menu_book'),
  agent: both('bubble.left', 'chat_bubble'),
  workflow: both('point.3.connected.trianglepath.dotted', 'account_tree'),
  tool: both('wrench.and.screwdriver', 'build'),
  token: both('key', 'key'),
  run: both('play.fill', 'play_arrow'),
  end: both('flag', 'flag'),
  question: both('questionmark.bubble', 'contact_support'),
  undo: both('arrow.uturn.backward', 'undo'),
  redo: both('arrow.uturn.forward', 'redo'),
  fit: both('arrow.up.left.and.arrow.down.right', 'fit_screen'),
  tidy: both('square.grid.2x2', 'grid_view'),
  less: both('minus', 'remove'),
  think: both('lightbulb', 'lightbulb'),
  copy: both('doc.on.doc', 'content_copy'),
  retry: both('arrow.clockwise', 'refresh'),
  share: both('square.and.arrow.up', 'ios_share'),
  check: both('checkmark', 'check'),
  clock: both('clock', 'history'),
  star: both('star.fill', 'star'),
  user: both('person', 'person'),
  archive: both('archivebox', 'archive'),
  unarchive: both('tray.and.arrow.up', 'unarchive'),
  toMain: both('arrow.turn.up.left', 'reply'),
  fromMain: both('arrow.turn.down.right', 'subdirectory_arrow_right'),
  memory: both('brain', 'neurology'),
  settings: both('slider.horizontal.3', 'tune'),
  server: both('cloud', 'cloud'),
  computer: both('desktopcomputer', 'desktop_windows'),
  info: both('info.circle', 'info'),
  warning: both('exclamationmark.circle', 'error'),
  qr: both('qrcode.viewfinder', 'qr_code_scanner'),
  connections: both('powerplug', 'power'),
  consent: both('lock.shield', 'shield'),
  add: both('plus', 'add'),
  search: both('magnifyingglass', 'search'),
  filter: both('line.3.horizontal.decrease', 'filter_list'),
  edit: both('pencil', 'edit'),
  grip: both('line.3.horizontal', 'drag_handle'),
  rename: both('pencil', 'edit'),
  remove: both('trash', 'delete'),
} satisfies Partial<Record<AnyIcon, Platforms>>

export type IconName = keyof typeof glyphs
/** The name for menus and bars, which the system draws on iPhone. */
export const symbolOf = (name: IconName) => glyphs[name].ios

type Props = { name: IconName; size: number; color?: string; bold?: boolean; /** Does not grow with the text. */ fixed?: boolean }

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

/** expo-symbols draws a symbol in this typeface when it does not fit it to a box. */
const DRAWN = 14

/** The icon exactly as the system draws it in the top bar. */
export function BarIcon({ name }: { name: IconName }) {
  const size = round.float.icon
  if (!isIOS) return <SymbolView name={glyphs[name]} size={size} tintColor={colors.ink} />
  // The system does not fit icons into a square but draws them as type, so the magnifier and the filter differ in size.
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
