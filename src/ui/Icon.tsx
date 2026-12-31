import {
  Archive, ArchiveRestore, ArrowDown, ArrowLeft, ArrowRight, ArrowRightToLine, ArrowUp, ArrowUpLeft, ArrowUpRight, BookOpen, Brain, Check, CheckCheck, ChevronDown, ChevronLeft, ChevronRight, ChevronUp,
  CircleAlert, Clock3, Cloud, CloudOff, Copy, CornerDownRight, CornerUpLeft, Ellipsis, FileText, Flag, GitFork, Globe, Info, KeyRound, Layers, LayoutGrid, Lightbulb, ListTodo, type LucideProps, Maximize, MessageCircle, MessageCircleQuestionMark, Mic, Minus,
  Monitor, Moon, PanelLeft, PanelRight, Paperclip, Pencil, Plug, Plus, QrCode, RotateCw, Search, Settings2, Share, ShieldQuestion, SlidersHorizontal, SmilePlus, Square,
  Play, Redo2, SquarePen, SquareTerminal, Star, Sun, Trash2, Undo2, UserRound, Volume2, Workflow, Wrench, X,
} from 'lucide-react'
import type { ComponentType } from 'react'
import type { IconName as AnyIcon } from '../design/icons'

const Stop = ({ size, 'aria-label': label }: LucideProps) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-label={label} aria-hidden={label ? undefined : true}><rect x="2" y="2" width="20" height="20" rx="6" /></svg>
)
const FullPlay = (props: LucideProps) => <Play {...props} fill="currentColor" />
const FullStar = (props: LucideProps) => <Star {...props} fill="currentColor" strokeWidth={0} />

/** The second value optically evens out drawings that fill less or more of their box than the others. */
const glyphs = {
  back: [ArrowLeft],
  forward: [ArrowRight],
  up: [ArrowUp],
  down: [ArrowDown],
  close: [X, 1.1],
  more: [Ellipsis],
  panel: [PanelLeft],
  aside: [PanelRight],
  openLink: [ArrowUpRight],
  chevronLeft: [ChevronLeft],
  chevronRight: [ChevronRight],
  chevronUp: [ChevronUp],
  chevronDown: [ChevronDown],
  chat: [MessageCircle],
  chats: [MessageCircle],
  newChat: [SquarePen],
  archive: [Archive],
  unarchive: [ArchiveRestore],
  toMain: [CornerUpLeft],
  fromMain: [CornerDownRight],
  send: [ArrowUp, 1.25],
  stop: [Stop, 0.75],
  acceptSuggestion: [ArrowRightToLine],
  insert: [ArrowUpLeft],
  attach: [Paperclip],
  mic: [Mic, 1.12],
  speaker: [Volume2, 1.06],
  think: [Lightbulb],
  copy: [Copy],
  retry: [RotateCw],
  share: [Share],
  branch: [GitFork],
  react: [SmilePlus],
  file: [FileText],
  memory: [Brain],
  tasks: [ListTodo],
  browser: [Globe],
  command: [SquareTerminal],
  skill: [BookOpen],
  agent: [MessageCircle],
  workflow: [Workflow],
  connections: [Plug],
  tool: [Wrench],
  token: [KeyRound],
  run: [FullPlay, 0.88],
  end: [Flag],
  question: [MessageCircleQuestionMark, 1.06],
  undo: [Undo2],
  redo: [Redo2],
  fit: [Maximize, 0.94],
  tidy: [LayoutGrid, 0.94],
  less: [Minus, 1.12],
  check: [Check],
  received: [CheckCheck],
  clock: [Clock3],
  context: [Layers],
  cancelled: [Square],
  info: [Info],
  warning: [CircleAlert],
  consent: [ShieldQuestion],
  star: [FullStar],
  settings: [SlidersHorizontal],
  server: [Cloud],
  serverOff: [CloudOff],
  computer: [Monitor],
  serverSettings: [Settings2],
  user: [UserRound],
  qr: [QrCode],
  light: [Sun],
  dark: [Moon],
  add: [Plus, 1.12],
  search: [Search],
  rename: [Pencil],
  edit: [Pencil],
  remove: [Trash2],
} satisfies Partial<Record<AnyIcon, [ComponentType<LucideProps>, number?]>>

export type IconName = keyof typeof glyphs
type Props = { name: IconName; size?: number; /** A thicker stroke for small marks. */ bold?: boolean; label?: string }

export function Icon({ name, size = 16, bold, label }: Props) {
  const [Glyph, scale = 1]: [ComponentType<LucideProps>, number?] = glyphs[name]
  return <Glyph size={Math.round(size * scale)} strokeWidth={bold ? 2.25 : 2} aria-label={label} />
}
