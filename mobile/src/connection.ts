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

// Aplikacja przychodzi z komputera, na którym działa Meldbot, więc znamy już jego adres.
const host = Constants.expoConfig?.hostUri?.split(':')[0] ?? 'localhost'

export const servers = createServers({
  docs: AsyncStorage,
  secrets: { get: SecureStore.getItemAsync, set: SecureStore.setItemAsync, remove: SecureStore.deleteItemAsync },
  entrance: createEntrance((url, headers) => fetch(url, { redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(PATIENCE), headers })),
  computer: `http://${host}:${API_PORT}`,
  erase: (id) => cacheOf(id).erase(),
})

export const session = createSession({ servers, cacheOf, fetch: fetch as unknown as typeof globalThis.fetch })

/** Otwiera ostatni serwer albo komputer, którego kod QR właśnie zeskanowano. */
export async function start() {
  const link = await Linking.getInitialURL().catch(() => null)
  await servers.load(link?.match(/[?&]code=([a-z0-9-]+)/)?.[1])
  await session.open()
}
