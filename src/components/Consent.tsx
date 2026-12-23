import { ShieldQuestion } from 'lucide-react'
import { useEffect } from 'react'
import type { Answer, Ask } from '../types'

type Props = {
  asks: Ask[]
  /** Na niezabezpieczonym połączeniu można tylko odmówić. */
  safe: boolean
  onAnswer(id: string, answer: Answer): void
}

/** Prośba agenta o zgodę na polecenie. Nie zabiera fokusu, żeby pisanie nie zatwierdziło jej przypadkiem. */
export function Consent({ asks, safe, onAnswer }: Props) {
  const [ask] = asks
  useEffect(() => {
    if (ask) window.desktop?.callUser?.()
  }, [ask?.id])
  if (!ask) return null
  const { id, title, detail } = ask
  return (
    <section className="consent" key={id} role="alertdialog" aria-labelledby="consent-title" aria-describedby="consent-detail">
      <h2 id="consent-title">
        <ShieldQuestion size={16} /> Prośba o zgodę
        <small>
          {title}
          {asks.length > 1 && ` · jeszcze ${asks.length - 1}`}
        </small>
      </h2>
      <pre id="consent-detail" tabIndex={0}>{detail}</pre>
      {!safe && <p>Ta sieć nie jest szyfrowana, więc zgodę dasz w aplikacji na komputerze.</p>}
      <div className="consent-actions">
        <button onClick={() => onAnswer(id, false)}>Odmów</button>
        {safe && (
          <>
            <button onClick={() => onAnswer(id, 'all')}>Zezwalaj do końca odpowiedzi</button>
            <button className="primary" onClick={() => onAnswer(id, 'once')}>Zezwól raz</button>
          </>
        )}
      </div>
    </section>
  )
}
