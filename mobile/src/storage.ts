import AsyncStorage from '@react-native-async-storage/async-storage'
import { Directory, File, Paths } from 'expo-file-system'
import { createCache, type Files } from './cache'

const folderOf = (parts: string[]) => new Directory(Paths.document, ...parts)

const files: Files = {
  save(parts, name, data) {
    const folder = folderOf(parts)
    const target = new File(folder, name)
    if (target.exists) return
    folder.create({ intermediates: true, idempotent: true })
    target.writeSync(data)
  },
  read: async (parts, name) => new File(folderOf(parts), name).text(),
  remove(parts) {
    const folder = folderOf(parts)
    if (folder.exists) folder.delete()
  },
}

/** Pamięć telefonu dla jednego serwera. */
export const cacheOf = (id: string) => createCache(id, { docs: AsyncStorage, files })
