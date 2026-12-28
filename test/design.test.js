import assert from 'node:assert/strict'
import { globSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { toCss } from '../src/design/css.ts'
import { icons } from '../src/design/icons.ts'
import { darkShadow, palette, shadow, titlebar } from '../src/design/tokens.ts'

// Makes sure screens take values from src/design, and buttons and fields from src/ui and mobile/src/ui.

const read = (file) => readFileSync(file, 'utf8')
const list = (pattern, ...exempt) =>
  globSync(pattern).map((file) => file.replaceAll('\\', '/')).filter((file) => !exempt.some((part) => file.startsWith(part)))
/** Comments can mention anything. */
const bare = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

test('on Windows only the title bar can start dragging the window', () => {
  const css = bare(read('src/styles.css'))
  const handles = [...css.matchAll(/([^{}]+)\{[^{}]*-webkit-app-region:\s*drag\s*;/g)]
    .flatMap(match => match[1].split(',').map(selector => selector.trim()))
    .filter(selector => !selector.includes("[data-desktop='darwin']"))
  assert.deepEqual(handles, ['[data-desktop] .titlebar'])
})

function check(files, rules) {
  assert.ok(files.length > 0, 'The pattern matches no file.')
  const found = files.flatMap((file) => {
    const text = bare(read(file))
    return rules.flatMap(([rule, advice]) => (text.match(rule) ?? []).map((hit) => `${file}: "${hit.trim()}" → ${advice}`))
  })
  assert.deepEqual(found, [])
}

const color = [/#[\da-f]{3,8}\b(?!-)|\b(?:rgb|hsl)a?\(/gi, 'a color from src/design/tokens.ts']

test('screens on the computer are made of components from src/ui', () => {
  // Brand mark colors do not depend on the theme.
  const files = list('src/{App.tsx,components/**/*.tsx,connect/*.tsx}', 'src/components/ModelIcon.tsx')
  check(files, [
    color,
    [/<(?:button|textarea|select|dialog)\b/g, 'a component from src/ui'],
    [/<input\b(?![^>]*type="file")/g, 'Field or Switch from src/ui'],
    [/from 'lucide-react'/g, 'Icon from src/ui, named in src/design/icons.ts'],
  ])
})

test('screen styles on the computer use variables', () => {
  check(['src/styles.css', 'src/connect/connect.css', 'src/components/workflow/workflow.css'], [
    color,
    [/(?:^|[\s,>+~(])(?:button|input|textarea|select)(?=[\s,.:[{>)])/gm, 'a component class from src/ui/ui.css'],
    [/font-size:\s*[\d.]+px/g, 'a type size variable'],
  ])
})

test('screens on the phone are made of components from mobile/src/ui', () => {
  // The drops are a moving drawing, not part of the screen.
  const files = list('mobile/src/**/*.{ts,tsx}', 'mobile/src/ui/', 'mobile/src/theme.ts', 'mobile/src/Drops.tsx')
  check(files, [
    color,
    [/import [^;]*?\b(?:Pressable|Touchable\w+|Button|TextInput|Switch)\b[^;]*?from 'react-native'/g, 'a component from mobile/src/ui'],
    [/from 'expo-(?:symbols|glass-effect)'/g, 'Icon or Glass from mobile/src/ui'],
    [/fontSize:\s*\d+/g, 'type from mobile/src/theme.ts'],
  ])
})

test('the shared icon list has no needless names', () => {
  const platforms = read('src/ui/Icon.tsx') + read('mobile/src/ui/Icon.tsx')
  assert.deepEqual(icons.filter((name) => !new RegExp(`\\b${name}\\b`).test(platforms)), [])
})

test('files that cannot import the values have the same colors', () => {
  const main = read('electron/main.js')
  for (const value of [palette.dark.rail, palette.light.rail]) assert.ok(main.includes(value), `electron/main.js: missing ${value}`)
  assert.match(main, new RegExp(`height: ${titlebar}\\b`))
  assert.ok(read('index.html').includes(palette.dark.rail), 'index.html: theme-color')
  assert.ok(read('mobile/app.json').includes(palette.dark.paper), 'mobile/app.json: backgroundColor')
})

test('only the chat agent island gets the subtle resting shadow in light and dark themes', () => {
  const tokensCss = toCss()
  const [lightBlock, darkBlock = ''] = tokensCss.split(":root[data-theme='dark']")
  assert.ok(lightBlock.includes(`--shadow-subtle: ${shadow.subtle};`))
  assert.ok(darkBlock.includes(`--shadow-subtle: ${darkShadow.subtle};`))

  const styles = bare(read('src/styles.css'))
  assert.match(styles, /\.island::before\s*\{[^}]*box-shadow:\s*var\(--shadow-subtle\)/)
  assert.doesNotMatch(styles, /\.(?:server-island|subscriptions)::before\s*\{[^}]*box-shadow:/)

  const ui = bare(read('src/ui/ui.css'))
  const closedIsland = ui.match(/\.dynamic-island::before\s*\{([^}]*)\}/)?.[1] ?? ''
  assert.doesNotMatch(closedIsland, /box-shadow:/)
  assert.match(ui, /\.dynamic-island\[data-open='true'\]::before\s*\{[^}]*box-shadow:\s*var\(--shadow-high\)/)
})

test('the connectors UI renders the T3 Code logo in an app-sized theme-aware tile', () => {
  const settings = bare(read('src/components/AdaptersSettings.tsx'))
  assert.match(settings, /<AdapterIcon\s+kind=\{adapter\.kind\}\s*\/>/)
  assert.match(settings, /<AdapterIcon\s+kind=\{kind\.id\}\s*\/>/)

  const icon = bare(read('src/components/AdapterIcon.tsx'))
  assert.match(icon, /kind === 't3code'/)
  assert.match(icon, /fill="currentColor"/)
  assert.match(icon, /<Icon\s+name="command"/)

  const styles = bare(read('src/styles.css'))
  assert.match(styles, /\.adapter-icon\s*\{[^}]*width:\s*32px;[^}]*height:\s*32px;[^}]*border-radius:\s*9px;/)
  assert.match(styles, /\.adapter-icon\[data-kind='t3code'\]\s*\{[^}]*color:\s*var\(--paper\);[^}]*background:\s*var\(--ink\);/)
})

test('wide Markdown scrolls inside the card and keeps readable columns', () => {
  const css = bare(read('src/styles.css'))
  assert.match(css, /\.reply > \.from-bot\s*\{[^}]*max-width:\s*100%/)
  assert.match(css, /\.table, \.from-bot pre\s*\{[^}]*max-width:\s*100%[^}]*overflow-x:\s*auto[^}]*overscroll-behavior-x:\s*contain/)
  assert.match(css, /\.table table\s*\{[^}]*width:\s*max-content/)
  assert.match(css, /\.table :is\(th, td\)\s*\{[^}]*max-width:\s*\d+ch/)
  const phone = read('mobile/src/Markdown.tsx')
  assert.equal(phone.match(/<ScrollView horizontal style=\{styles.blockScroll\}/g).length, 2)
  assert.match(phone, /blockScroll: \{[^}]*maxWidth: '100%'/)
})
