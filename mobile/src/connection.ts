import AsyncStorage from '@react-native-async-storage/async-storage'
import Constants from 'expo-constants'
import * as SecureStore from 'expo-secure-store'
import { fetch } from 'expo/fetch'
import { Linking } from 'react-native'
import { createEntrance } from '../../core/entrance.js'
import { createServers } from './servers'
import { createSession } from './session'
import { cacheOf } from './storage'

const API_PORT = 5190
const PATIENCE = 8000

// Obok serwera, z którego przychodzi aplikacja, działa też Meldbot, więc znamy już jego adres.
const origin = `http://${Constants.expoConfig?.hostUri?.split(':')[0] ?? 'localhost'}:${API_PORT}`

export const servers = createServers({
  docs: AsyncStorage,
  secrets: { get: SecureStore.getItemAsync, set: SecureStore.setItemAsync, remove: SecureStore.deleteItemAsync },
  entrance: createEntrance((url, headers) => fetch(url, { redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(PATIENCE), headers }), origin),
  origin,
  erase: (id) => cacheOf(id).erase(),
})

export const session = createSession({ servers, cacheOf, fetch: fetch as unknown as typeof globalThis.fetch })

/** Otwiera ostatni serwer albo ten, którego kod QR właśnie zeskanowano. */
export async function start() {
  const link = await Linking.getInitialURL().catch(() => null)
  await servers.load(link?.match(/[?&]code=([a-z0-9-]+)/)?.[1])
  await session.open()
}
