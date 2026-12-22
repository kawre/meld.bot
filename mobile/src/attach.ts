import { File } from 'expo-file-system'
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator'
import { launchCameraAsync, launchImageLibraryAsync, requestCameraPermissionsAsync } from 'expo-image-picker'
import { ActionSheetIOS, Alert, Linking } from 'react-native'
import type { Attachment } from '../../src/types'
import { isIOS } from './theme'

// Te same limity co na komputerze (src/lib/files.ts).
const MAX_SIDE = 1600
const MAX_TEXT = 400_000

type Picture = { uri: string; name: string; width?: number; height?: number }

/** Zmniejsza obraz; przy okazji zamienia HEIC z iPhone'a na JPEG, który czyta każdy model. */
async function shrink({ uri, name, width, height }: Picture): Promise<Attachment> {
  try {
    const context = ImageManipulator.manipulate(uri)
    const size = width && height ? { width, height } : await context.renderAsync()
    if (Math.max(size.width, size.height) > MAX_SIDE) {
      context.resize(size.width > size.height ? { width: MAX_SIDE } : { height: MAX_SIDE })
    }
    const { base64 } = await (await context.renderAsync()).saveAsync({ base64: true, compress: 0.8, format: SaveFormat.JPEG })
    return { name, kind: 'image', data: `data:image/jpeg;base64,${base64}` }
  } catch {
    throw new Error(`Nie udało się odczytać obrazu „${name}”.`)
  }
}

async function takePhoto() {
  const { granted } = await requestCameraPermissionsAsync()
  if (!granted) {
    Alert.alert('Brak dostępu do aparatu', 'Włącz go dla Expo Go w ustawieniach telefonu.', [
      { text: 'Nie teraz', style: 'cancel' },
      { text: 'Ustawienia', onPress: () => void Linking.openSettings() },
    ])
    return []
  }
  const { assets } = await launchCameraAsync({ mediaTypes: 'images' })
  return Promise.all((assets ?? []).map((asset) => shrink({ ...asset, name: 'Zdjęcie.jpg' })))
}

async function pickPhotos() {
  const { assets } = await launchImageLibraryAsync({ mediaTypes: 'images', allowsMultipleSelection: true, selectionLimit: 5 })
  return Promise.all((assets ?? []).map((asset) => shrink({ ...asset, name: asset.fileName ?? 'Zdjęcie.jpg' })))
}

async function pickFiles() {
  const { canceled, result } = await File.pickFileAsync({ multipleFiles: true })
  return canceled ? [] : Promise.all(result.map(read))
}

/** Obrazy zmniejsza, pliki tekstowe wczytuje w całości. Reszty model nie przeczyta. */
async function read(file: File): Promise<Attachment> {
  const { name, uri, type, size } = file
  const unsupported = new Error(`„${name}”: obsługiwane są obrazy i pliki tekstowe.`)
  if (type.startsWith('image/') && type !== 'image/svg+xml') return shrink({ uri, name })
  if (/^(video|audio)\/|pdf|zip/.test(type)) throw unsupported
  if (size > MAX_TEXT) throw new Error(`Plik „${name}” jest za duży (limit 400 kB).`)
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
  { title: 'Zrób zdjęcie', pick: takePhoto },
  { title: 'Wybierz zdjęcia', pick: pickPhotos },
  { title: 'Wybierz pliki', pick: pickFiles },
]

/** Systemowy arkusz „co dodać”; wybrane rzeczy oddaje już gotowe do wysłania. */
export function attach(onAdd: (files: Attachment[]) => void) {
  const run = (pick: () => Promise<Attachment[]>) =>
    void pick().then((files) => files.length > 0 && onAdd(files), ({ message }: Error) => Alert.alert('Nie dodano pliku', message))
  if (!isIOS) {
    Alert.alert('Dodaj', undefined, sources.map(({ title, pick }) => ({ text: title, onPress: () => run(pick) })), { cancelable: true })
    return
  }
  ActionSheetIOS.showActionSheetWithOptions(
    { options: [...sources.map(({ title }) => title), 'Anuluj'], cancelButtonIndex: sources.length, userInterfaceStyle: 'dark' },
    (index) => {
      if (sources[index]) run(sources[index].pick)
    },
  )
}
