import { Camera, CameraView } from 'expo-camera'
import { useRef } from 'react'
import { StyleSheet, View } from 'react-native'
import { colors } from '../theme'

/** Po tylu ms próbujemy ponownie z tym samym kodem, np. gdy serwer nie odpowiedział. */
const AGAIN = 4000

/** Pyta o zgodę na aparat, zanim pokażemy podgląd. `blocked` znaczy, że system już o nią nie zapyta. */
export async function askCamera() {
  const { granted, canAskAgain } = await Camera.requestCameraPermissionsAsync().catch(() => ({ granted: false, canAskAgain: true }))
  return { granted, blocked: !granted && !canAskAgain }
}

type Props = {
  /** Treść kodu przed aparatem; ten sam kod wraca dopiero po chwili. */
  onText(text: string): void
  /** Aparatu nie ma albo nie działa. */
  onProblem(): void
}

/** Czyta kod QR z aparatu. Obraz nie opuszcza telefonu. */
export function Scanner({ onText, onProblem }: Props) {
  const last = useRef({ text: '', at: 0 })
  return (
    <View style={styles.frame} accessible accessibilityLabel="Podgląd z aparatu">
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={({ data }) => {
          if (!data || (data === last.current.text && Date.now() - last.current.at < AGAIN)) return
          last.current = { text: data, at: Date.now() }
          onText(data)
        }}
        onMountError={onProblem}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  frame: { width: '100%', maxWidth: 340, aspectRatio: 1, overflow: 'hidden', borderRadius: 32, borderCurve: 'continuous', backgroundColor: colors.raised },
})
