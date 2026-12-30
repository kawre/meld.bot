import { colorFor, COLORS, iconFor, ICONS } from '../../core/marks.js'
import { t, type Text } from '../i18n/index.ts'
import type { Chat, ThreadLook } from '../types'

export { ICONS }
export type Tone = keyof typeof COLORS

const names: Record<string, Text> = {
  chat: 'Chat', chart: 'Chart', money: 'Wallet', receipt: 'Receipt', bank: 'Bank', work: 'Briefcase', handshake: 'Handshake', law: 'Scales', code: 'Code', bug: 'Bug',
  server: 'Server', data: 'Data', rocket: 'Rocket', write: 'Pen', book: 'Book', study: 'School', language: 'Languages', science: 'Science', research: 'Telescope', news: 'News',
  idea: 'Light bulb', plan: 'Checklist', calendar: 'Calendar', target: 'Target', travel: 'Plane', car: 'Car', bike: 'Bike', map: 'Map', mountain: 'Mountain', food: 'Food',
  coffee: 'Coffee', shopping: 'Shopping', gift: 'Gift', package: 'Parcel', health: 'Health', sport: 'Dumbbell', trophy: 'Trophy', home: 'House', tools: 'Hammer', garden: 'Plant',
  pet: 'Paw', family: 'People', heart: 'Heart', music: 'Music', film: 'Film', game: 'Game', photo: 'Camera', art: 'Palette', marketing: 'Megaphone', mail: 'Mail',
  security: 'Shield', energy: 'Lightning', weather: 'Weather', world: 'Globe',
}
const tones: Record<Tone, Text> = {
  blue: 'Blue', teal: 'Teal', green: 'Green', lime: 'Lime', yellow: 'Yellow', orange: 'Orange', red: 'Red', pink: 'Pink', violet: 'Violet', slate: 'Grey',
}
export const TONES = Object.keys(COLORS) as Tone[]
export const nameOfIcon = (icon: string) => t(names[icon] ?? 'Chat')
export const nameOfTone = (tone: Tone) => t(tones[tone])
export const hexOf = (color?: string) => COLORS[color as Tone] ?? COLORS.slate

/** The look of a thread, also before the server has picked what the user did not choose. */
export const markOf = ({ title, goal, icon, color }: ThreadLook, others: Chat[] = []) => ({ icon: icon ?? iconFor(title, goal), color: color ?? colorFor(others) })

type Template = { name: Text; icon: string; color: Tone; goal: Text }
/** Threads people often want, ready to take or to change. */
export const templates: Template[] = [
  { name: 'Stock market', icon: 'chart', color: 'green', goal: 'Follow the companies I ask about. Give figures with their date and source, and say what speaks for and against.' },
  { name: 'Work', icon: 'work', color: 'blue', goal: 'Help me with matters at work: messages, plans and decisions. Keep track of what is still open.' },
  { name: 'Health and training', icon: 'sport', color: 'red', goal: 'Plan my training and meals, remember my results and adjust the plan to them.' },
  { name: 'Travel', icon: 'travel', color: 'teal', goal: 'Plan trips with me: dates, connections, places to stay and costs, in one list that stays up to date.' },
  { name: 'Learning', icon: 'study', color: 'violet', goal: 'Teach me step by step. Ask questions, check my answers and come back to what I got wrong.' },
  { name: 'Home', icon: 'home', color: 'orange', goal: 'Help me run the home: shopping, repairs, bills and dates to remember.' },
]
