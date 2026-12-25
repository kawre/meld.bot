import { bezier, control, darkShadow, dot, motion, palette, radius, round, row, scrim, shadow, signal, spinnerDelay, titlebar, touch, type, veil } from './tokens.ts'

type Values = Record<string, string | number>

const kebab = (name: string) => name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)
const write = (values: Values, prefix = '') =>
  Object.entries(values).map(([name, value]) => `  --${prefix}${kebab(name)}: ${typeof value === 'number' ? `${value}px` : value};\n`).join('')
const boxes = Object.fromEntries(Object.entries(round).map(([name, { box }]) => [name, box]))
const veils = Object.fromEntries(Object.entries(veil).map(([name, part]) => [name, `color-mix(in srgb, var(--ink) ${part * 100}%, transparent)`]))

/** Values from tokens.ts as CSS variables: `--ink`, `--round-medium`, `--text-footnote`… */
export const toCss = () => `:root {
${write(palette.light)}${write(signal)}${write(veils)}${write({ scrim, titlebar, dot, ease: bezier(motion.ease), spinnerDelay: `${spinnerDelay}ms` })}${write(shadow, 'shadow-')}${write(boxes, 'round-')}${write(control, 'control-')}${write(row.desktop, 'row-')}${write(radius, 'radius-')}${write(type.desktop, 'text-')}  color-scheme: light;
}
:root[data-theme='dark'] {
${write(palette.dark)}${write(darkShadow, 'shadow-')}  color-scheme: dark;
}
@media (pointer: coarse) {
  :root {
${write({ 'round-medium': touch, 'round-large': touch, 'control-tiny': touch, 'text-body': type.desktop.field })}  }
}
`
