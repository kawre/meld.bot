import Constants from 'expo-constants'
import * as SecureStore from 'expo-secure-store'
import { fetch } from 'expo/fetch'
import { Linking } from 'react-native'
import { connect, setPassword } from '../../src/lib/api'

const CODE = 'meldbot.code'
const API_PORT = 5190

// Aplikacja przychodzi z komputera, na którym działa Meldbot, więc znamy już jego adres.
const host = Constants.expoConfig?.hostUri?.split(':')[0] ?? 'localhost'
connect({ origin: `http://${host}:${API_PORT}`, fetch: fetch as unknown as typeof globalThis.fetch })

/** Przyjmuje kod z zeskanowanego linku albo zapisany wcześniej. */
export async function restoreCode() {
  const link = await Linking.getInitialURL().catch(() => null)
  const scanned = link?.match(/[?&]code=([a-z0-9-]+)/)?.[1]
  if (scanned) return saveCode(scanned)
  setPassword((await SecureStore.getItemAsync(CODE).catch(() => null)) ?? '')
}

export async function saveCode(code: string) {
  setPassword(code)
  // Bez zapisu kod trzeba podać po następnym uruchomieniu.
  await SecureStore.setItemAsync(CODE, code).catch(() => {})
}
