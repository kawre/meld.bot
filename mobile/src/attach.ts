import { File } from 'expo-file-system'
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator'
import { launchCameraAsync, launchImageLibraryAsync, requestCameraPermissionsAsync } from 'expo-image-picker'
import { ActionSheetIOS, Alert, Linking } from 'react-native'
import { t } from '../../src/i18n'
import { addAttachments, isPdf, type Picked } from '../../src/lib/pdf'
import type { Attachment } from '../../src/types'
import { session } from './connection'
import { isIOS, scheme } from './theme'

// The same limits as on the computer (src/lib/files.ts).
const MAX_SIDE = 1600
const MAX_TEXT = 400_000

type Picture = { uri: string; name: string; width?: number; height?: number }

/** Shrinks an image and, along the way, turns HEIC from an iPhone into JPEG, which every model can read. */
export async function shrink({ uri, name, width, height }: Picture): Promise<Attachment> {
  try {
    const context = ImageManipulator.manipulate(uri)
    const size = width && height ? { width, height } : await context.renderAsync()
    if (Math.max(size.width, size.height) > MAX_SIDE) {
      context.resize(size.width > size.height ? { width: MAX_SIDE } : { height: MAX_SIDE })
    }
    const { base64 } = await (await context.renderAsync()).saveAsync({ base64: true, compress: 0.8, format: SaveFormat.JPEG })
    return { name, kind: 'image', data: `data:image/jpeg;base64,${base64}` }
  } catch {
    throw new Error(t('Could not read the image "{name}"', { name }))
  }
}

async function takePhoto() {
  const { granted } = await requestCameraPermissionsAsync()
  if (!granted) {
    Alert.alert(t('No camera access'), t('Turn it on for Expo Go in the phone settings.'), [
      { text: t('Not now'), style: 'cancel' },
      { text: t('Settings'), onPress: () => void Linking.openSettings() },
    ])
    return []
  }
  const { assets } = await launchCameraAsync({ mediaTypes: 'images' })
  return (assets ?? []).map((asset): Picked => {
    const name = `${t('Photo')}.jpg`
    return { name, read: () => shrink({ ...asset, name }) }
  })
}

async function pickPhotos() {
  const { assets } = await launchImageLibraryAsync({ mediaTypes: 'images', allowsMultipleSelection: true, selectionLimit: 5 })
  return (assets ?? []).map((asset): Picked => {
    const name = asset.fileName ?? `${t('Photo')}.jpg`
    return { name, read: () => shrink({ ...asset, name }) }
  })
}

/** `pdf` shows right away, and only then goes to the server to be read. */
async function pickFiles() {
  const { canceled, result } = await File.pickFileAsync({ multipleFiles: true })
  if (canceled) return []
  return result.map((file): Picked => isPdf(file)
    ? { pdf: file, encode: () => file.base64() }
    : { name: file.name, read: () => read(file) })
}

/** Shrinks images and loads text files whole. The model cannot read anything else. */
async function read(file: File): Promise<Attachment> {
  const { name, uri, type, size } = file
  const unsupported = new Error(t('"{name}": only images, PDFs and text files are supported', { name }))
  if (type.startsWith('image/') && type !== 'image/svg+xml') return shrink({ uri, name })
  if (/^(video|audio)\/|zip/.test(type)) throw unsupported
  if (size > MAX_TEXT) throw new Error(t('The file "{name}" is too large (limit 400 kB)', { name }))
  let data: string
  try {
    data = new TextDecoder('utf-8', { fatal: true }).decode(await file.bytes())
  } catch {
    throw unsupported
  }
  if (data.includes('\0') || data.startsWith('%PDF-')) throw unsupported
  return { name, kind: 'text', data }
}

const sources = [
  { title: 'Take a photo', pick: takePhoto },
  { title: 'Pick photos', pick: pickPhotos },
  { title: 'Pick files', pick: pickFiles },
] as const

/** The system "what to add" sheet; puts the picked items into the draft it was opened from. */
export function attach(change: (edit: (files: Attachment[]) => Attachment[]) => void) {
  const refuse = ({ message }: Error) => Alert.alert(t('The file was not added'), message)
  function add(picked: Picked[]) {
    return addAttachments(picked, { edit: change, onRefuse: refuse, onWarn: Alert.alert }, session.read()?.connection)
  }
  const run = (pick: () => Promise<Picked[]>) => void pick().then(add).catch(refuse)
  if (!isIOS) {
    Alert.alert(t('Add'), undefined, sources.map(({ title, pick }) => ({ text: t(title), onPress: () => run(pick) })), { cancelable: true })
    return
  }
  ActionSheetIOS.showActionSheetWithOptions(
    { options: [...sources.map(({ title }) => t(title)), t('Cancel')], cancelButtonIndex: sources.length, userInterfaceStyle: scheme },
    (index) => {
      if (sources[index]) run(sources[index].pick)
    },
  )
}
