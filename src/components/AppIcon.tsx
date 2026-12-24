import { type CSSProperties, useState } from 'react'
import { agentColors } from '../lib/agents'
import { useAppLogo } from '../lib/logos'

const colors = agentColors.slice(0, -1)
const colorOf = (id: string) => colors[[...id].reduce((sum, sign) => (sum * 31 + sign.charCodeAt(0)) >>> 0, 0) % colors.length]

export function AppIcon({ id, name }: { id: string; name: string }) {
  const logo = useAppLogo(id)
  const [shown, show] = useState('')
  return (
    <i className="app-icon" data-logo={(logo && shown === logo) || undefined} style={{ '--app-color': colorOf(id) } as CSSProperties} aria-hidden="true">
      {[...(name.trim() || id)][0]?.toUpperCase()}
      {logo && <img src={logo} alt="" draggable={false} onLoad={() => show(logo)} />}
    </i>
  )
}
