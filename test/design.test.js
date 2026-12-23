import assert from 'node:assert/strict'
import { globSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { icons } from '../src/design/icons.ts'
import { palette, titlebar } from '../src/design/tokens.ts'

// Pilnuje, żeby ekrany brały wartości z src/design, a przyciski i pola z src/ui oraz mobile/src/ui.

const read = (file) => readFileSync(file, 'utf8')
const list = (pattern, ...exempt) =>
  globSync(pattern).map((file) => file.replaceAll('\\', '/')).filter((file) => !exempt.some((part) => file.startsWith(part)))
/** Komentarze mogą wspominać o czymkolwiek. */
const bare = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

function check(files, rules) {
  assert.ok(files.length > 0, 'Wzorzec nie pasuje do żadnego pliku.')
  const found = files.flatMap((file) => {
    const text = bare(read(file))
    return rules.flatMap(([rule, advice]) => (text.match(rule) ?? []).map((hit) => `${file}: „${hit.trim()}” → ${advice}`))
  })
  assert.deepEqual(found, [])
}

const color = [/#[\da-f]{3,8}\b(?!-)|\b(?:rgb|hsl)a?\(/gi, 'kolor z src/design/tokens.ts']

test('ekrany na komputerze są z komponentów src/ui', () => {
  // Kolory znaków firmowych nie zależą od motywu.
  const files = list('src/{App.tsx,components/*.tsx,connect/*.tsx}', 'src/components/ModelIcon.tsx')
  check(files, [
    color,
    [/<(?:button|textarea|select|dialog)\b/g, 'komponent z src/ui'],
    [/<input\b(?![^>]*type="file")/g, 'Field albo Switch z src/ui'],
    [/from 'lucide-react'/g, 'Icon z src/ui, nazwa w src/design/icons.ts'],
  ])
})

test('style ekranów na komputerze używają zmiennych', () => {
  check(['src/styles.css', 'src/connect/connect.css'], [
    color,
    [/(?:^|[\s,>+~(])(?:button|input|textarea|select)(?=[\s,.:[{>)])/gm, 'klasa komponentu z src/ui/ui.css'],
    [/font-size:\s*[\d.]+px/g, 'zmienna z rozmiarem pisma'],
  ])
})

test('ekrany na telefonie są z komponentów mobile/src/ui', () => {
  // Krople są ruchomym rysunkiem, a nie częścią ekranu.
  const files = list('mobile/src/**/*.{ts,tsx}', 'mobile/src/ui/', 'mobile/src/theme.ts', 'mobile/src/Drops.tsx')
  check(files, [
    color,
    [/import [^;]*?\b(?:Pressable|Touchable\w+|Button|TextInput|Switch)\b[^;]*?from 'react-native'/g, 'komponent z mobile/src/ui'],
    [/from 'expo-(?:symbols|glass-effect)'/g, 'Icon albo Glass z mobile/src/ui'],
    [/fontSize:\s*\d+/g, 'type z mobile/src/theme.ts'],
  ])
})

test('wspólna lista ikon nie ma zbędnych nazw', () => {
  const platforms = read('src/ui/Icon.tsx') + read('mobile/src/ui/Icon.tsx')
  assert.deepEqual(icons.filter((name) => !new RegExp(`\\b${name}\\b`).test(platforms)), [])
})

test('pliki, które nie mogą importować wartości, mają te same kolory', () => {
  const main = read('electron/main.js')
  for (const value of [palette.dark.rail, palette.light.rail]) assert.ok(main.includes(value), `electron/main.js: brak ${value}`)
  assert.match(main, new RegExp(`height: ${titlebar}\\b`))
  assert.ok(read('index.html').includes(palette.dark.rail), 'index.html: theme-color')
  assert.ok(read('mobile/app.json').includes(palette.dark.paper), 'mobile/app.json: backgroundColor')
})
