// Small made-up PDFs for tests, written by hand so that no document of a real person is needed.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { init } from '@embedpdf/pdfium'
import jpeg from 'jpeg-js'

/** Letters outside ASCII need a name and a code in the font. */
const LETTERS = { ą: 'aogonek', ć: 'cacute', ę: 'eogonek', ł: 'lslash', ń: 'nacute', ó: 'oacute', ś: 'sacute', ź: 'zacute', ż: 'zdotaccent', Ł: 'Lslash', Ż: 'Zdotaccent' }
const codes = Object.keys(LETTERS)
const FONT = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding << /Type /Encoding /BaseEncoding /WinAnsiEncoding /Differences [128 ${Object.values(LETTERS).map((name) => `/${name}`).join(' ')}] >> >>`

const encode = (text) => Buffer.from([...text].map((letter) => (codes.includes(letter) ? 128 + codes.indexOf(letter) : letter.charCodeAt(0))))
  .toString('latin1').replace(/[\\()]/g, '\\$&')
const stream = (data, head = '') => Buffer.concat([Buffer.from(`<< ${head} /Length ${data.length} >>\nstream\n`), Buffer.from(data), Buffer.from('\nendstream')])

/** Puts numbered objects together; the first one is the catalog. */
export function assemble(objects) {
  const pieces = [Buffer.from('%PDF-1.7\n')]
  const places = []
  let at = pieces[0].length
  objects.forEach((object, index) => {
    const piece = Buffer.concat([Buffer.from(`${index + 1} 0 obj\n`), Buffer.isBuffer(object) ? object : Buffer.from(object, 'latin1'), Buffer.from('\nendobj\n')])
    places.push(at)
    pieces.push(piece)
    at += piece.length
  })
  const table = places.map((place) => `${String(place).padStart(10, '0')} 00000 n \n`).join('')
  pieces.push(Buffer.from(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${table}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${at}\n%%EOF\n`))
  return Buffer.concat(pieces)
}

/**
 * Each page is its text, an empty string or `{image, text}` with a JPEG over the whole page.
 * @param {(string | {image: {data: Buffer, width: number, height: number}, text?: string})[]} pages
 * @param {number} [size] of the letters
 */
export function makePdf(pages, size = 14) {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '', FONT]
  const add = (object) => objects.push(object) && `${objects.length} 0 R`
  const kids = pages.map((page) => {
    const { image, text } = typeof page === 'string' ? { text: page } : page
    const picture = image && add(stream(image.data, `/Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`))
    const lines = (text ?? '').split('\n').filter(Boolean).map((line) => `(${encode(line)}) Tj T*`).join('\n')
    const content = `${picture ? 'q 595 0 0 842 0 0 cm /Im Do Q\n' : ''}${lines && `BT /F ${size} Tf ${size * 1.4} TL 50 780 Td\n${lines}\nET`}`
    const drawing = add(stream(Buffer.from(content, 'latin1')))
    return add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F 3 0 R >> ${picture ? `/XObject << /Im ${picture} >>` : ''} >> /Contents ${drawing} >>`)
  })
  objects[1] = `<< /Type /Pages /Count ${kids.length} /Kids [${kids.join(' ')}] >>`
  return assemble(objects)
}

/** A filled form: the value lies in a field, not in the page's own text. */
export function makeForm(value) {
  const look = stream(Buffer.from(`/Tx BMC BT /F 14 Tf 4 6 Td (${encode(value)}) Tj ET EMC`, 'latin1'), '/Type /XObject /Subtype /Form /BBox [0 0 300 24] /Resources << /Font << /F 3 0 R >> >>')
  return assemble([
    '<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [6 0 R] /DR << /Font << /F 3 0 R >> >> /DA (/F 14 Tf 0 g) >> >>',
    '<< /Type /Pages /Count 1 /Kids [4 0 R] >>', FONT,
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F 3 0 R >> >> /Contents 5 0 R /Annots [6 0 R] >>',
    stream(Buffer.from('BT /F 14 Tf 50 780 Td (First and last name of the person filling in the form:) Tj ET')),
    `<< /Type /Annot /Subtype /Widget /FT /Tx /T (name) /V (${encode(value)}) /F 4 /Rect [50 740 350 764] /P 4 0 R /DA (/F 14 Tf 0 g) /AP << /N 7 0 R >> >>`,
    look,
  ])
}

const wasmBinary = readFileSync(new URL(import.meta.resolve('@embedpdf/pdfium/pdfium.wasm')))
async function load(bytes) {
  const pdfium = await init({ wasmBinary })
  pdfium.PDFiumExt_Init()
  const at = pdfium.pdfium._malloc(bytes.length)
  pdfium.pdfium.HEAPU8.set(bytes, at)
  return { pdfium, doc: pdfium.FPDF_LoadMemDocument(at, bytes.length, '') }
}

/** What a scanner would make of a page with this text: a picture without any letters. */
export async function photograph(text, { size = 20, width = 1240, height = 1754 } = {}) {
  const { pdfium, doc } = await load(makePdf([text], size))
  const page = pdfium.FPDF_LoadPage(doc, 0)
  const bitmap = pdfium.FPDFBitmap_Create(width, height, 0)
  pdfium.FPDFBitmap_FillRect(bitmap, 0, 0, width, height, 0xffffffff)
  pdfium.FPDF_RenderPageBitmap(bitmap, page, 0, 0, width, height, 0, 0x10)
  const at = pdfium.FPDFBitmap_GetBuffer(bitmap)
  const { data } = jpeg.encode({ data: pdfium.pdfium.HEAPU8.slice(at, at + width * height * 4), width, height }, 70)
  return { data, width, height }
}

/** The same document, opening only with the password. An empty one leaves just the owner's, which restricts printing and copying. */
export async function lock(bytes, password) {
  const { pdfium, doc } = await load(bytes)
  if (!pdfium.EPDF_SetEncryption(doc, password, `${password}-owner`, password ? 0xffff : 0)) throw new Error('Not encrypted')
  const writer = pdfium.PDFiumExt_OpenFileWriter()
  pdfium.PDFiumExt_SaveAsCopy(doc, writer)
  const size = pdfium.PDFiumExt_GetFileWriterSize(writer)
  const at = pdfium.pdfium._malloc(size)
  pdfium.PDFiumExt_GetFileWriterData(writer, at, size)
  return Buffer.from(pdfium.pdfium.HEAPU8.slice(at, at + size))
}

const md5 = (...parts) => createHash('md5').update(Buffer.concat(parts)).digest()
/** Newer OpenSSL no longer has this cipher. */
function rc4(key, data) {
  const box = Uint8Array.from({ length: 256 }, (_, index) => index)
  const swap = (a, b) => ([box[a], box[b]] = [box[b], box[a]])
  let b = 0
  for (let a = 0; a < 256; a++) swap(a, (b = (b + box[a] + key[a % key.length]) & 255))
  let a = b = 0
  return Buffer.from(data.map((byte) => {
    a = (a + 1) & 255
    b = (b + box[a]) & 255
    swap(a, b)
    return byte ^ box[(box[a] + box[b]) & 255]
  }))
}

/** A page locked the way old programs did it; their passwords are plain bytes. */
export function lockOld(text, /** @type {Buffer} */ password) {
  const filler = Buffer.from('28BF4E5E4E758A4164004E56FFFA01082E2E00B6D0683E802F0CA9FE6453697A', 'hex')
  const fill = (word) => Buffer.concat([word, filler]).subarray(0, 32)
  const id = Buffer.alloc(16, 7)
  const owner = rc4(md5(fill(Buffer.from('owner'))).subarray(0, 5), fill(password))
  const key = md5(fill(password), owner, Buffer.from([0xfc, 0xff, 0xff, 0xff]), id).subarray(0, 5)
  const drawing = rc4(md5(key, Buffer.from([4, 0, 0, 0, 0])).subarray(0, 10), Buffer.from(`BT /F 14 Tf 50 700 Td (${text}) Tj ET`))
  const file = assemble([
    '<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >> >> >>',
    stream(drawing), `<< /Filter /Standard /V 1 /R 2 /P -4 /O <${owner.toString('hex')}> /U <${rc4(key, filler).toString('hex')}> >>`,
  ])
  const mark = `<${id.toString('hex')}>`
  return Buffer.from(file.toString('latin1').replace('/Root 1 0 R', `/Root 1 0 R /Encrypt 5 0 R /ID [${mark} ${mark}]`), 'latin1')
}
