// `npm run package:server`: pliki, które pobiera polecenie instalacyjne (docker/get.sh), do folderu release/server.
import { existsSync } from 'node:fs'
import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { gzipSync } from 'node:zlib'

/** Archiwum tar, takie samo na każdym systemie: bez właściciela i z prawami, których potrzebują kontenery. */
export function pack(files) {
  const blocks = []
  for (const { name, data } of files) {
    if (Buffer.byteLength(name) > 100) throw new Error(`Za długa nazwa pliku: ${name}`)
    const head = Buffer.alloc(512)
    const octal = (value, at, size) => head.write(value.toString(8).padStart(size - 1, '0'), at)
    head.write(name)
    octal(0o644, 100, 8)
    octal(0, 108, 8)
    octal(0, 116, 8)
    octal(data.length, 124, 12)
    octal(Math.floor(Date.now() / 1000), 136, 12)
    head.write('        0', 148)
    head.write('ustar\x0000', 257, 'latin1')
    head.write(`${head.reduce((sum, byte) => sum + byte, 0).toString(8).padStart(6, '0')}\0 `, 148)
    blocks.push(head, data, Buffer.alloc((512 - (data.length % 512)) % 512))
  }
  return Buffer.concat([...blocks, Buffer.alloc(1024)])
}

/** Wszystko, z czego serwer buduje obrazy. Interfejs jest już zbudowany. */
export async function collect(root) {
  if (!existsSync(path.join(root, 'dist/index.html'))) throw new Error('Brakuje zbudowanego interfejsu (npm run build).')
  const files = []
  async function add(from, name) {
    if (from.endsWith('node_modules')) return
    const list = await readdir(from, { withFileTypes: true }).catch(() => null)
    if (!list) return void files.push({ name, data: await readFile(from) })
    for (const entry of list) await add(path.join(from, entry.name), `${name}/${entry.name}`)
  }
  for (const name of ['package.json', 'compose.yaml', '.dockerignore', 'dist', 'core', 'providers', 'server', 'docker', 'node_modules/qr']) await add(path.join(root, name), name)
  return files
}


if (import.meta.main) {
  const root = path.join(import.meta.dirname, '..')
  const to = path.join(root, 'release/server')
  await mkdir(to, { recursive: true })
  await writeFile(path.join(to, 'meldbot-server.tgz'), gzipSync(pack(await collect(root))))
  await copyFile(path.join(root, 'docker/get.sh'), path.join(to, 'install.sh'))
  console.log(`Gotowe: ${to}`)
}
