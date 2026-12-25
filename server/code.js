// `npm run code`: shows this server's access code, also as a QR code for the phone.
import encodeQR from 'qr'
import { makeLink } from '../core/link.js'

const { MELDBOT_PASSWORD: code, MELDBOT_URL, MELDBOT_HTTPS_URL, HOST, PORT = '5173' } = process.env
if (!code) {
  console.error('This server has no code yet. Set MELDBOT_PASSWORD (at least 12 characters) in the .env file.')
  process.exit(1)
}
// Behind Caddy or `tailscale serve` the server does not know the address other devices see it at.
const isHidden = !HOST || ['127.0.0.1', 'localhost', '::1', '0.0.0.0', '::'].includes(HOST)
const known = MELDBOT_HTTPS_URL || MELDBOT_URL
const origin = known ? new URL(known).origin : isHidden ? null : `http://${HOST}:${PORT}`
if (origin) console.log(`\n${encodeQR(makeLink(origin, code), 'ascii')}\nLink: ${makeLink(origin, code)}\nServer URL: ${origin}`)
else console.log('To see a QR code too, put the server address in .env, e.g. MELDBOT_URL=https://chat.example.com')
console.log(`Access code: ${code}\n`)
