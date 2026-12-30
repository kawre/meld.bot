// How a thread looks: an icon that says what it is for, and a colour. Until someone chooses, both are picked here.
import { ChatError } from './ports.js'

/** Each icon with the beginnings of words, in English and Polish without accents, that ask for it in a title. */
const WORDS = {
  chat: '',
  chart: 'stock market trad invest portfolio analys crypto gield akcj inwest analiz krypto notowa wykres statyst',
  money: 'money budget salar saving pieni budzet pensj oszczed wydatk',
  receipt: 'tax invoice bill account podat faktur rachun ksiegow pit vat',
  bank: 'bank loan mortgage credit kredyt hipote pozycz lokat',
  work: 'work job career client business prac firm klient biznes karier rekrut',
  handshake: 'deal contract negotiat umow negocj wspolpr',
  law: 'law legal court prawo prawn sad urzad',
  code: 'code program script app website develop dashboard repo kod program skrypt aplikac stron',
  bug: 'bug fix error debug flaky blad bled napraw',
  server: 'server deploy host docker linux network serwer wdroz siec',
  data: 'data database excel spreadsheet dane danych baz arkusz',
  rocket: 'launch startup release project start premier projekt',
  write: 'write essay blog text letter copy pisan tekst list artyk',
  book: 'book read book story ksiaz czyta lektur',
  study: 'study learn exam course school nauk uczy egzamin kurs szko studi',
  language: 'language english spanish german french translat jezyk angiels hiszpan niemiec francus tlumacz',
  science: 'science experiment chemis physic nauka eksperym chemi fizyk',
  research: 'research search compare badani resear porown poszuk',
  news: 'news press wiadomo prasa prasow',
  idea: 'idea brainstorm pomys inspirac',
  plan: 'plan task todo goal zadani cel organiz',
  calendar: 'calendar meeting schedule event kalendarz spotka termin wydarz',
  target: 'habit focus challenge nawyk wyzwan',
  travel: 'travel trip flight train weekend holiday vacation podroz pociag wyjazd lot wakac urlop wycieczk',
  car: 'car drive auto samoch',
  bike: 'bike cycl rower',
  map: 'map place route city map miejsc tras miast',
  mountain: 'mountain hike climb gor wspinacz szlak',
  food: 'food diet restaurant meal recipe cook chef dinner kuchn jedzeni diet restaura posil przepis gotow obiad',
  coffee: 'coffee tea kaw herbat',
  shopping: 'shop buy purchase price zakup kup sklep cen',
  gift: 'gift birthday present christmas prezent urodzin swiet',
  package: 'order delivery parcel zamowi dostaw paczk',
  health: 'health doctor medic sleep zdrow lekarz lek sen badan',
  sport: 'gym training workout fitness sport trening silown cwicz bieg',
  trophy: 'contest champion league football konkurs mistrz lig pilk mecz',
  home: 'home house flat apartment dom mieszkan wynaj',
  tools: 'repair renovat build diy remont budow majster',
  garden: 'garden plant ogrod roslin kwiat',
  pet: 'dog cat pet pies psa kot zwierz',
  family: 'family friend child kid rodzin dziec przyjaci znajom',
  heart: 'love date wedding relationship slub wesel randk zwiaz',
  music: 'music song guitar playlist muzyk piosen gitar',
  film: 'film movie series video serial wideo youtube kino',
  game: 'game play gra gier gry steam',
  photo: 'photo camera picture zdjec fotogr aparat',
  art: 'design draw paint logo rysun malow grafik projektow',
  marketing: 'market campaign advert social reklam kampan',
  mail: 'mail inbox poczt skrzynk',
  security: 'security password privacy bezpiecz hasl prywat',
  energy: 'energy electric prad energ fotowolt',
  weather: 'weather forecast pogod prognoz',
  world: 'world politic histor swiat polity',
}
export const ICONS = Object.keys(WORDS)
/** The tones work on the dark and on the light background alike, because the interface mixes them with the ink. */
export const COLORS = { blue: '#5B9DFF', teal: '#2FB8A6', green: '#55B96A', lime: '#A3B93A', yellow: '#E0B030', orange: '#F08A3C', red: '#EF6461', pink: '#E878B0', violet: '#9B83F5', slate: '#8A94A6' }
const TONES = Object.keys(COLORS)
/** What a thread is for, in the words of the user. It goes to the model with every message. */
export const MAX_GOAL = 1500

const wordsOf = (text) => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('\u0142', 'l').match(/\p{L}+/gu) ?? []
const known = ICONS.flatMap((icon) => WORDS[icon].split(' ').filter(Boolean).map((start) => ({ icon, start })))

/** The icon of the first word that asks for one, and of the longest of those it matches. Texts are given from the most telling one. */
export function iconFor(...texts) {
  for (const word of texts.flatMap((text) => wordsOf(text ?? ''))) {
    const [best] = known.filter(({ start }) => (start.length > 3 ? word.startsWith(start) : word === start)).sort((a, b) => b.start.length - a.start.length)
    if (best) return best.icon
  }
  return 'chat'
}

/** The colour the fewest of the other threads on the list have. The wanted one wins only among equals. */
export function colorFor(others, wanted) {
  const uses = (tone) => others.filter(({ color, archived }) => color === tone && !archived).length
  return TONES.toSorted((a, b) => uses(a) - uses(b) || Number(b === wanted) - Number(a === wanted))[0]
}

/** A thread always has an icon, a colour and a place on the list, which only the user changes. */
export function dressed(chat, others) {
  if (chat.icon && chat.color && chat.place !== undefined) return chat
  return {
    ...chat,
    icon: chat.icon ?? iconFor(chat.title, chat.goal, chat.messages.find(({ role, by }) => role === 'user' && !by)?.text.slice(0, 200)),
    color: chat.color ?? colorFor(others),
    place: chat.place ?? Math.max(-1, ...others.map(({ place }) => place ?? -1)) + 1,
  }
}

/** What someone chose for a thread. Only known fields are taken; an empty goal removes it. */
export function readLook(raw) {
  const { icon, color, goal } = Object(raw)
  const wrong = (icon !== undefined && !ICONS.includes(icon)) || (color !== undefined && !Object.hasOwn(COLORS, color)) || (goal !== undefined && (typeof goal !== 'string' || goal.trim().length > MAX_GOAL))
  if (wrong) throw new ChatError('invalid', 'Invalid data.')
  return { ...(icon && { icon }), ...(color && { color }), ...(goal !== undefined && { goal: goal.trim() || undefined }) }
}
