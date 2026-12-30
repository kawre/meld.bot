import type { Skin } from '../src/skin/contract'

// A second look, only to check that the skin can be swapped: a circle with a letter.
const shapes = ['a', 'b', 'c']

export const skin: Skin = {
  styles: [],
  shapes,
  newShape: 'b',
  glances: ['!', '?'],
  Figure: ({ look, variant, activity }) => (
    <svg data-letters={variant} viewBox="0 0 40 40" fontSize="20" textAnchor="middle">
      <circle cx="20" cy="20" r="18" fill={look.color} />
      <text x="20" y="27">
        {activity === 'working' ? '…' : activity === 'glance' ? look.expression : shapes.includes(look.shape) ? look.shape : 'a'}
      </text>
    </svg>
  ),
  Working: ({ color }) => (
    <svg data-letters="working" viewBox="0 0 19 12">
      <rect y="4" width="19" height="4" fill={color} />
    </svg>
  ),
}
