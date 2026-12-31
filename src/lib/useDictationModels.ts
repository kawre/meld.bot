import { type Connection, getDictationModels } from './api.ts'
import { useOffer } from './useOffer.ts'

export function useDictationModels(saved: string, online: boolean, to?: Connection) {
  const { offer, ...rest } = useOffer(getDictationModels, saved, { online, to })
  return { ...rest, models: offer ?? [], empty: offer?.length === 0 }
}

export type DictationModels = ReturnType<typeof useDictationModels>
