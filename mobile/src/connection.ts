import AsyncStorage from '@react-native-async-storage/async-storage'
import { uuid } from 'expo'
import Constants from 'expo-constants'
import * as SecureStore from 'expo-secure-store'
import { fetch } from 'expo/fetch'
import { Linking, Platform } from 'react-native'
import { createEntrance } from '../../core/entrance.js'
import { createServers } from './servers'
import { createSession } from './session'
import { cacheOf } from './storage'

const API_PORT = 5190
const PATIENCE = 8000

// Meldbot also runs next to the server the app comes from, so we already know its address.
const origin = `http://${Constants.expoConfig?.hostUri?.split(':')[0] ?? 'localhost'}:${API_PORT}`

export const servers = createServers({
  docs: AsyncStorage,
  secrets: { get: SecureStore.getItemAsync, set: SecureStore.setItemAsync, remove: SecureStore.deleteItemAsync },
  entrance: createEntrance((url, headers) => fetch(url, { redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(PATIENCE), headers }), origin),
  origin,
  erase: (id) => cacheOf(id).erase(),
})

let deviceSeed: string | undefined
async function deviceFor(url: string) {
  if (!deviceSeed) {
    deviceSeed = await SecureStore.getItemAsync('meldbot.device').catch(() => null) ?? uuid.v4()
    await SecureStore.setItemAsync('meldbot.device', deviceSeed).catch(() => {})
  }
  return { key: uuid.v5(url, deviceSeed), name: Platform.OS === 'ios' ? 'Meldbot iOS' : 'Meldbot Android' }
}

export const session = createSession({ servers, cacheOf, deviceFor, fetch: fetch as unknown as typeof globalThis.fetch })

/** Opens the last server, or the one whose QR code was just scanned. */
export async function start() {
  const link = await Linking.getInitialURL().catch(() => null)
  await servers.load(link?.match(/[?&]code=([a-z0-9-]+)/)?.[1])
  await session.open()
}
