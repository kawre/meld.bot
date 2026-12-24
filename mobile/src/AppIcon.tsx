import { Component, type ReactNode, useMemo, useState } from 'react'
import { Image, StyleSheet, Text, View } from 'react-native'
import { parse, SvgAst, type XmlAST } from 'react-native-svg'
import { agentColors } from '../../src/lib/agents'
import { useAppLogo } from '../../src/lib/logos'
import { useConversations } from './chats'
import { colors, type } from './theme'

const tints = agentColors.slice(0, -1)
const tintOf = (id: string) => tints[[...id].reduce((sum, sign) => (sum * 31 + sign.charCodeAt(0)) >>> 0, 0) % tints.length]

function checked(node: XmlAST) {
  const links = [node.props.href, node.props.xlinkHref].filter((link) => link !== undefined)
  if ((node.tag === 'image' || node.tag === 'feImage') && links.some((link) => !String(link).startsWith('data:'))) throw new Error('Remote picture')
  for (const child of node.children) if (typeof child === 'object') checked(child)
  return node
}

function drawingOf(logo: string) {
  try {
    const bytes = Uint8Array.from(atob(logo.slice(logo.indexOf(',') + 1)), (sign) => sign.charCodeAt(0))
    const drawing = parse(new TextDecoder().decode(bytes), checked)
    if (drawing?.tag !== 'svg') return null
    const { viewBox, width, height } = drawing.props
    if (!viewBox && parseFloat(String(width)) > 0 && parseFloat(String(height)) > 0) drawing.props.viewBox = `0 0 ${parseFloat(String(width))} ${parseFloat(String(height))}`
    return drawing
  } catch {
    return null
  }
}

function Drawing({ logo }: { logo: string }) {
  const drawing = useMemo(() => drawingOf(logo), [logo])
  return drawing && <View style={styles.logo}><SvgAst ast={drawing} override={{ width: 20, height: 20 }} /></View>
}

function Picture({ logo }: { logo: string }) {
  const [loaded, setLoaded] = useState(false)
  return <View style={[styles.logo, !loaded && styles.waiting]}>
    <Image source={{ uri: logo }} style={styles.picture} resizeMode="contain" onLoad={() => setLoaded(true)} />
  </View>
}

class Guard extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false }
  static getDerivedStateFromError() {
    return { broken: true }
  }
  render() {
    return this.state.broken ? null : this.props.children
  }
}

export function AppIcon({ id, name }: { id: string; name: string }) {
  const { connection } = useConversations()
  const logo = useAppLogo(id, connection)
  return <View style={[styles.tile, { backgroundColor: `${tintOf(id)}4D` }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <Text allowFontScaling={false} style={styles.letter}>{[...(name.trim() || id)][0]?.toUpperCase()}</Text>
    {!!logo && <Guard key={logo}>
      {logo.startsWith('data:image/svg+xml') ? <Drawing logo={logo} /> : <Picture logo={logo} />}
    </Guard>}
  </View>
}

const styles = StyleSheet.create({
  tile: { width: 32, height: 32, borderRadius: 9, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  letter: { color: colors.ink, fontSize: type.subheadline.fontSize, fontWeight: '600' },
  logo: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center', borderRadius: 9, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white },
  waiting: { opacity: 0 },
  picture: { width: 20, height: 20 },
})
