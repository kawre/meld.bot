import { Round } from '../ui/Round'

type ButtonProps = { open: boolean; size: 'small' | 'large'; onPress(): void }

/** Ikona po prawej stronie górnego paska. */
export function AsideButton({ open, size, onPress }: ButtonProps) {
  return (
    <Round
      kind={size === 'large' ? 'floating' : 'plain'}
      size={size}
      icon="aside"
      label="Panel rozmowy"
      aria-expanded={open}
      aria-controls="aside"
      onPress={onPress}
    />
  )
}

/** Panel po prawej stronie rozmowy; na razie pusty. W wąskim oknie wysuwa się nad rozmowę. */
export function Aside({ open, narrow, onClose }: { open: boolean; narrow: boolean; onClose(): void }) {
  return (
    <aside className="aside" id="aside" aria-label="Panel rozmowy" inert={!open}>
      {narrow && <AsideButton size="large" open={open} onPress={onClose} />}
    </aside>
  )
}
