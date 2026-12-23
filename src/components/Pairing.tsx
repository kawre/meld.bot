import encodeQR from 'qr'
import { Modal } from './Modal'

/** Kod QR i kod do przepisania dla kolejnego urządzenia. */
export function Pairing({ link, code, onClose }: { link: string; code: string; onClose(): void }) {
  return (
    <Modal title="Połącz urządzenie" onClose={onClose}>
      <div className="modal-content pairing">
        <img alt="Kod QR do połączenia" src={`data:image/svg+xml,${encodeURIComponent(encodeQR(link, 'svg'))}`} />
        <p>Zeskanuj go aparatem telefonu albo w Meldbocie na innym komputerze. Jest w nim adres i kod dostępu, więc nic nie trzeba wpisywać. Kto ma ten kod, ma dostęp do wszystkich rozmów.</p>
        <dl>
          <dt>Adres</dt>
          <dd>{location.host}</dd>
          <dt>Kod dostępu</dt>
          <dd>{code}</dd>
        </dl>
      </div>
    </Modal>
  )
}
