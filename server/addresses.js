// Which addresses agents may reach, from their computer (docker/gateway.js) and with a token (vault/): the public internet only.
import { lookup } from 'node:dns/promises'
import { BlockList, isIPv4 } from 'node:net'

const PRIVATE = [
  '0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8', '169.254.0.0/16', '172.16.0.0/12', '192.0.0.0/24',
  '192.0.2.0/24', '192.88.99.0/24', '192.168.0.0/16', '198.18.0.0/15', '198.51.100.0/24', '203.0.113.0/24', '224.0.0.0/3',
]

/** @param {string[]} [extra] public addresses of this host; its own firewall does not see traffic from containers */
export function createFilter(extra = [], resolve = lookup) {
  const blocked = new BlockList()
  for (const range of PRIVATE) {
    const [address, bits] = range.split('/')
    blocked.addSubnet(address, Number(bits))
  }
  for (const address of extra) if (isIPv4(address)) blocked.addAddress(address)

  /** Resolves once and returns the address to connect to, so a name cannot change its mind after the check. */
  return async function allow(host, port) {
    // Web and high ports only: no mail, SSH or other system services.
    if (!(port === 80 || port === 443 || (port >= 1024 && port <= 65535))) throw new Error('port not allowed')
    const addresses = await resolve(host.replace(/^\[|\]$/g, ''), { family: 4, all: true })
    const open = addresses.find(({ address }) => isIPv4(address) && !blocked.check(address))
    if (!open) throw new Error('address not allowed')
    return open.address
  }
}
