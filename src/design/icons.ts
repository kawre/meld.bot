/**
 * All the app's icons: the name says what an icon means, not how it looks.
 * The platform picks the drawing: Lucide in src/ui/Icon.tsx, SF Symbols and Material in mobile/src/ui/Icon.tsx.
 */
export const icons = [
  // Moving around the app
  'back', 'forward', 'up', 'down', 'close', 'more', 'panel', 'aside', 'openLink',
  'chevronLeft', 'chevronRight', 'chevronUp', 'chevronDown',
  // Chats and messages
  'chat', 'chats', 'newChat', 'send', 'stop', 'insert', 'attach', 'file', 'mic', 'think', 'copy', 'retry', 'share', 'branch', 'react',
  // What agents do
  'tasks', 'browser', 'command', 'skill', 'agent', 'agents', 'workflow', 'connections', 'tool', 'token',
  // Workflows
  'run', 'end', 'question', 'undo', 'redo', 'fit', 'tidy', 'less',
  // Status
  'check', 'received', 'clock', 'cancelled', 'info', 'warning', 'consent', 'star', 'context',
  // Agents and groups
  'newAgent', 'group', 'moveToGroup', 'addGroup', 'settings', 'pin', 'unpin',
  // Servers and the device
  'server', 'serverOff', 'computer', 'serverSettings', 'user', 'qr', 'light', 'dark',
  // Lists
  'add', 'search', 'filter', 'edit', 'grip', 'rename', 'remove',
] as const

export type IconName = (typeof icons)[number]
