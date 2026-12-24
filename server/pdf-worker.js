// Reads one PDF and exits. It runs in a thread of its own (pdf.js), because a PDF can come from anyone: PDFium is
// compiled to WebAssembly here, without a JavaScript engine for scripts in documents, and it sees no network and no disk.
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { parentPort, workerData } from 'node:worker_threads'
import { init } from '@embedpdf/pdfium'
import jpeg from 'jpeg-js'

const { bytes, limits } = workerData
/** One form for accented letters, however the keyboard put them together. PDFium turns them into Latin-1 for older files. */
const password = (workerData.password ?? '').normalize('NFC')
const started = performance.now()

// A tiny file can ask for gigabytes, e.g. with a huge picture inside.
const grow = WebAssembly.Memory.prototype.grow
WebAssembly.Memory.prototype.grow = function (pages) {
  if (this.buffer.byteLength + pages * 65536 > limits.memory) throw new RangeError('Too much memory for one PDF')
  return grow.call(this, pages)
}

const wasmBinary = readFileSync(createRequire(import.meta.url).resolve('@embedpdf/pdfium/pdfium.wasm'))
/** Codes from PDFium's headers. */
const PASSWORD = 4
const TEXT = 1
const IMAGE = 3
const WITH_NOTES = 0x01
const RGBA = 0x10

/** Text shorter than this next to a picture is a stamp or a page number, not the content. */
const FEW = 50
/** The same when the picture takes most of the page, e.g. a scan with a line added by the scanning app. */
const FEW_ON_SCAN = 200
const SAMPLE = 1000

class Refused extends Error {}

async function open() {
  const pdfium = await init({ wasmBinary, print() {}, printErr() {} })
  pdfium.PDFiumExt_Init()
  const at = pdfium.pdfium._malloc(bytes.length)
  if (!at) throw new RangeError('Out of memory')
  // Growing the memory replaces its views, so they are always taken anew.
  pdfium.pdfium.HEAPU8.set(bytes, at)
  const doc = pdfium.FPDF_LoadMemDocument(at, bytes.length, password)
  if (!doc) throw new Refused(pdfium.FPDF_GetLastError() === PASSWORD ? (password ? 'wrong-password' : 'locked') : 'damaged')
  return { pdfium, doc }
}

/** Calls `use` with the address of `size` free bytes. */
function borrow(pdfium, size, use) {
  const at = pdfium.pdfium._malloc(size)
  if (!at) throw new RangeError('Out of memory')
  try {
    return use(at)
  } finally {
    pdfium.pdfium._free(at)
  }
}

const tidy = (text) =>
  text.replace(/\r\n?/g, '\n')
    // PDFium marks a word divided at the end of a line this way.
    .replace(/[\u0002\uFFFE]/g, '-')
    .replace(/[\u0000-\u0008\u000B-\u001F]/g, '')
    .replace(/[^\S\n]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

/** `odd` means that the letters have no known meaning, although they look fine on the page. */
function readText(pdfium, page, room) {
  const all = pdfium.FPDFText_LoadPage(page)
  if (!all) return { text: '', odd: false, cut: false }
  try {
    const total = Math.max(0, pdfium.FPDFText_CountChars(all))
    const count = Math.min(total, room)
    const text = count === 0 ? '' : borrow(pdfium, (count + 1) * 2, (at) => {
      const written = pdfium.FPDFText_GetText(all, 0, count, at)
      return new TextDecoder('utf-16le').decode(pdfium.pdfium.HEAPU8.slice(at, at + Math.max(0, written - 1) * 2))
    })
    const sample = Math.min(count, SAMPLE)
    let unknown = 0
    for (let index = 0; index < sample; index++) {
      const code = pdfium.FPDFText_GetUnicode(all, index)
      if (pdfium.FPDFText_HasUnicodeMapError(all, index) === 1 || code === 0xfffd || (code >= 0xe000 && code <= 0xf8ff)) unknown++
    }
    return { text: tidy(text), odd: unknown > sample * 0.3, cut: count < total }
  } finally {
    pdfium.FPDFText_ClosePage(all)
  }
}

/** Whether the page has something besides text, and whether one picture covers most of it. */
function look(pdfium, page) {
  const area = pdfium.FPDF_GetPageWidthF(page) * pdfium.FPDF_GetPageHeightF(page)
  const count = Math.min(pdfium.FPDFPage_CountObjects(page), 2000)
  let drawn = false
  let scan = false
  borrow(pdfium, 16, (at) => {
    for (let index = 0; index < count && !scan; index++) {
      const object = pdfium.FPDFPage_GetObject(page, index)
      const type = pdfium.FPDFPageObj_GetType(object)
      if (type === TEXT) continue
      drawn = true
      if (type !== IMAGE || !pdfium.FPDFPageObj_GetBounds(object, at, at + 4, at + 8, at + 12)) continue
      const [left, bottom, right, top] = new Float32Array(pdfium.pdfium.HEAPU8.slice(at, at + 16).buffer)
      scan = (right - left) * (top - bottom) > area / 2
    }
  })
  return { drawn, scan }
}

function draw(pdfium, page) {
  const sides = [pdfium.FPDF_GetPageWidthF(page), pdfium.FPDF_GetPageHeightF(page)]
  const [width, height] = sides.map((side) => Math.max(1, Math.round((side * limits.side) / Math.max(...sides))))
  const bitmap = pdfium.FPDFBitmap_Create(width, height, 0)
  if (!bitmap) throw new RangeError('Out of memory')
  try {
    pdfium.FPDFBitmap_FillRect(bitmap, 0, 0, width, height, 0xffffffff)
    pdfium.FPDF_RenderPageBitmap(bitmap, page, 0, 0, width, height, 0, WITH_NOTES | RGBA)
    const at = pdfium.FPDFBitmap_GetBuffer(bitmap)
    const data = pdfium.pdfium.HEAPU8.slice(at, at + width * height * 4)
    return `data:image/jpeg;base64,${jpeg.encode({ data, width, height }, 75).data.toString('base64')}`
  } finally {
    pdfium.FPDFBitmap_Destroy(bitmap)
  }
}

function readPage({ pdfium, doc }, index, left) {
  let page = pdfium.FPDF_LoadPage(doc, index)
  if (!page) return { text: '', missed: true }
  try {
    // What somebody typed into a form lies beside the page. Flattened, it becomes a part of it.
    if (pdfium.FPDFPage_GetAnnotCount(page) > 0 && pdfium.FPDFPage_Flatten(page, 0) === 1) {
      pdfium.FPDF_ClosePage(page)
      page = pdfium.FPDF_LoadPage(doc, index)
    }
    const { text, odd, cut } = readText(pdfium, page, left.text)
    const letters = text.match(/[\p{L}\p{N}]/gu)?.length ?? 0
    const { drawn, scan } = look(pdfium, page)
    const needed = odd || (drawn && letters < FEW) || (scan && letters < FEW_ON_SCAN)
    const image = needed && left.pictures > 0 ? draw(pdfium, page) : undefined
    return { text: odd ? '' : text, ...(image && { image }), ...((cut || (needed && !image)) && { missed: true }) }
  } finally {
    if (page) pdfium.FPDF_ClosePage(page)
  }
}

async function read() {
  let book = await open()
  const pages = book.pdfium.FPDF_GetPageCount(book.doc)
  if (pages < 1) throw new Refused('damaged')
  const sheets = []
  const left = { text: limits.text, pictures: limits.pictures, errors: 3 }
  while (sheets.length < Math.min(pages, limits.pages) && left.text > 0 && left.errors > 0 && performance.now() - started < limits.time) {
    let sheet
    try {
      sheet = readPage(book, sheets.length, left)
    } catch {
      sheet = { text: '', missed: true }
      // After an error PDFium's memory cannot be trusted, so the next page gets a new one.
      if (--left.errors > 0) book = await open()
    }
    sheets.push(sheet)
    left.text -= sheet.text.length
    if (sheet.image) left.pictures--
  }
  return { pages, sheets }
}

try {
  parentPort.postMessage({ reading: await read() })
} catch (error) {
  parentPort.postMessage({ refused: error instanceof Refused ? error.message : 'broken' })
}
