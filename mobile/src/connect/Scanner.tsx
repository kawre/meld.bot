import { Camera, CameraView } from 'expo-camera'
import { useRef } from 'react'
import { StyleSheet, View } from 'react-native'
import { t } from '../../../src/i18n'
import { colors } from '../theme'

/** Asks for camera permission before we show the preview. `blocked` means the system will not ask again. */
export async function askCamera() {
  const { granted, canAskAgain } = await Camera.requestCameraPermissionsAsync().catch(() => ({ granted: false, canAskAgain: true }))
  return { granted, blocked: !granted && !canAskAgain }
}

type Props = {
  /** The content of the code, once for each new code in front of the camera. */
  onText(text: string): void
  /** There is no camera or it does not work. */
  onProblem(): void
}

/** Reads a QR code from the camera. The image never leaves the phone. */
export function Scanner({ onText, onProblem }: Props) {
  const last = useRef('')
  return (
    <View style={styles.frame} accessible accessibilityLabel={t('Camera preview')}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={({ data }) => {
          if (!data || data === last.current) return
          last.current = data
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
