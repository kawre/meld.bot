export const LIMITS = { key: 200, label: 80, apps: 30, agents: 100, input: 20_000 }

/** Offered before the user searches for anything. The ids are Composio's. */
export const POPULAR = [
  ['gmail', 'Gmail'], ['googlecalendar', 'Google Calendar'], ['googledrive', 'Google Drive'], ['googledocs', 'Google Docs'], ['googlesheets', 'Google Sheets'],
  ['notion', 'Notion'], ['outlook', 'Outlook'], ['todoist', 'Todoist'], ['slack', 'Slack'],
].map(([id, name]) => ({ id, name }))
