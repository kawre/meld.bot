import * as Haptics from 'expo-haptics'

// A phone without a vibration motor rejects the call, and that is not a chat error.
const quietly = (effect: Promise<void>) => void effect.catch(() => {})

export const haptics = {
  chosen: () => quietly(Haptics.selectionAsync()),
  lifted: () => quietly(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  dropped: () => quietly(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft)),
  sent: () => quietly(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  stopped: () => quietly(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Rigid)),
  finished: () => quietly(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft)),
  failed: () => quietly(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
}
