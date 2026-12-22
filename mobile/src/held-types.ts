import type { Href } from 'expo-router'
import type { ReactNode } from 'react'
import type { StyleProp, ViewStyle } from 'react-native'

export type HeldAction = {
  title: string
  symbol: 'doc.on.doc' | 'arrow.clockwise' | 'pencil' | 'square.and.pencil' | 'clock' | 'square.and.arrow.up' | 'trash'
  destructive?: boolean
  onPress(): void
}

export type HeldProps = {
  /** Polecenia w menu pod przytrzymaniem. */
  actions: HeldAction[]
  /** Dokąd prowadzi dotknięcie; przytrzymanie pokazuje wtedy podgląd tego ekranu. */
  href?: Href
  style: StyleProp<ViewStyle>
  /** Opis całości dla czytnika ekranu. */
  label?: string
  accessible?: boolean
  children: ReactNode
}
