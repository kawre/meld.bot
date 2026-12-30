import type { CSSProperties } from 'react'
import { t } from '../i18n'
import { hexOf, ICONS, nameOfIcon, nameOfTone, TONES } from '../lib/marks'
import { Press } from '../ui/Press'
import { Glyph } from './ThreadIcon'

type Props = { icon: string; color: string; onChange(look: { icon?: string; color?: string }): void }

/** The colour and icon of a thread. */
export function LookPicker({ icon, color, onChange }: Props) {
  return (
    <div className="look-picker" style={{ '--tone': hexOf(color) } as CSSProperties}>
      <div className="look-tones" role="radiogroup" aria-label={t('Color')}>
        {TONES.map((tone) => (
          <Press key={tone} role="radio" aria-checked={tone === color} label={nameOfTone(tone)} title={nameOfTone(tone)} style={{ '--tone': hexOf(tone) } as CSSProperties} onPress={() => onChange({ color: tone })} />
        ))}
      </div>
      <div className="look-icons" role="radiogroup" aria-label={t('Icon')}>
        {ICONS.map((one) => (
          <Press key={one} role="radio" aria-checked={one === icon} label={nameOfIcon(one)} title={nameOfIcon(one)} onPress={() => onChange({ icon: one })}><Glyph icon={one} size={18} /></Press>
        ))}
      </div>
    </div>
  )
}
