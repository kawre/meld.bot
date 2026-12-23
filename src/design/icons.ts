/**
 * Wszystkie ikony aplikacji: nazwa mówi, co ikona znaczy, a nie jak wygląda.
 * Rysunek wybiera platforma: Lucide w src/ui/Icon.tsx, SF Symbols i Material w mobile/src/ui/Icon.tsx.
 */
export const icons = [
  // Ruch po aplikacji
  'back', 'forward', 'up', 'down', 'close', 'more', 'panel', 'aside', 'openLink',
  'chevronLeft', 'chevronRight', 'chevronUp', 'chevronDown',
  // Rozmowy i wiadomości
  'chat', 'chats', 'newChat', 'send', 'stop', 'insert', 'attach', 'file', 'mic', 'think', 'copy', 'retry', 'share',
  // Stan
  'check', 'received', 'clock', 'cancelled', 'warning', 'consent', 'star', 'context',
  // Agenci i grupy
  'newAgent', 'group', 'moveToGroup', 'addGroup', 'leaveGroup', 'settings', 'pin', 'unpin',
  // Serwery i urządzenie
  'server', 'serverOff', 'computer', 'serverSettings', 'user', 'qr', 'light', 'dark',
  // Listy
  'add', 'search', 'filter', 'edit', 'grip', 'rename', 'remove',
] as const

export type IconName = (typeof icons)[number]
