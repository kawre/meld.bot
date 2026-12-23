// `npm run code`: pokazuje kod dostępu do tego serwera, też jako kod QR dla telefonu.
import encodeQR from 'qr'
import { makeLink } from '../core/link.js'

const { MELDBOT_PASSWORD: code, MELDBOT_URL, HOST, PORT = '5173' } = process.env
if (!code) {
  console.error('Ten serwer nie ma jeszcze kodu. Ustaw MELDBOT_PASSWORD (co najmniej 12 znaków) w pliku .env.')
  process.exit(1)
}
// Za Caddym albo `tailscale serve` serwer nie zna adresu, pod którym widzą go inne urządzenia.
const isHidden = !HOST || ['127.0.0.1', 'localhost', '::1', '0.0.0.0', '::'].includes(HOST)
const origin = MELDBOT_URL ? new URL(MELDBOT_URL).origin : isHidden ? null : `http://${HOST}:${PORT}`
if (origin) console.log(`\n${encodeQR(makeLink(origin, code), 'ascii')}\nLink: ${makeLink(origin, code)}\nAdres: ${origin}`)
else console.log('Aby zobaczyć też kod QR, wpisz w .env adres serwera, np. MELDBOT_URL=https://czat.twojadomena.pl')
console.log(`Kod dostępu: ${code}\n`)
