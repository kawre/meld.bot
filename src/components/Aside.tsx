import { Round } from '../ui/Round'

type ButtonProps = { open: boolean; onPress(): void }

/** Przełącznik panelu w prawym górnym rogu rozmowy. */
export function AsideButton({ open, onPress }: ButtonProps) {
  return (
    <Round
      kind="floating"
      size="large"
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
      {narrow && <AsideButton open={open} onPress={onClose} />}
    </aside>
  )
}
