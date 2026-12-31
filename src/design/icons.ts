/**
 * All the app's icons: the name says what an icon means, not how it looks.
 * The platform picks the drawing: Lucide in src/ui/Icon.tsx, SF Symbols and Material in mobile/src/ui/Icon.tsx.
 */
export const icons = [
  // Moving around the app
  'back', 'forward', 'up', 'down', 'close', 'more', 'panel', 'aside', 'openLink',
  'chevronLeft', 'chevronRight', 'chevronUp', 'chevronDown',
  // Chats and messages
  'chat', 'chats', 'newChat', 'archive', 'unarchive', 'toMain', 'fromMain', 'send', 'stop', 'acceptSuggestion', 'insert', 'attach', 'file', 'mic', 'speaker', 'think', 'copy', 'retry', 'share', 'branch', 'react',
  // What the agent has and does
  'memory', 'tasks', 'browser', 'command', 'skill', 'agent', 'workflow', 'connections', 'tool', 'token',
  // Workflows
  'run', 'end', 'question', 'undo', 'redo', 'fit', 'tidy', 'less',
  // Status
  'check', 'received', 'clock', 'cancelled', 'info', 'warning', 'consent', 'star', 'context',
  // Servers and the device
  'settings', 'server', 'serverOff', 'computer', 'serverSettings', 'user', 'qr', 'light', 'dark',
  // Lists
  'add', 'search', 'filter', 'edit', 'grip', 'rename', 'remove',
] as const

export type IconName = (typeof icons)[number]
