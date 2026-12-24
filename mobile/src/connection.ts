import AsyncStorage from '@react-native-async-storage/async-storage'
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
const clientName = Platform.OS === 'ios' ? 'Meldbot iOS' : 'Meldbot Android'

export const servers = createServers({
  docs: AsyncStorage,
  secrets: { get: SecureStore.getItemAsync, set: SecureStore.setItemAsync, remove: SecureStore.deleteItemAsync },
  entrance: createEntrance((url, headers, body) =>
    fetch(url, { method: body === undefined ? 'GET' : 'POST', redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(PATIENCE), headers, body }), origin, clientName),
  origin,
  erase: (id) => cacheOf(id).erase(),
})

export const session = createSession({ servers, cacheOf, clientName, fetch: fetch as unknown as typeof globalThis.fetch })

/** Opens the last server, or the one whose QR code was just scanned. */
export async function start() {
  const link = await Linking.getInitialURL().catch(() => null)
  await servers.load(link?.match(/[?&]code=([a-z0-9-]+)/)?.[1])
  await session.open()
}
