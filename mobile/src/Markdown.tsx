import { marked, type Token, type Tokens } from 'marked'
import { Fragment, memo, type ReactNode } from 'react'
import { Linking, Platform, ScrollView, StyleSheet, Text, View } from 'react-native'
import { colors, fonts } from './theme'

const mono = Platform.select({ ios: 'Menlo', default: 'monospace' })

function open(url: string) {
  // Odpowiedź modelu nie może otwierać innych aplikacji dowolnym schematem.
  if (/^(https?|mailto):/i.test(url)) void Linking.openURL(url).catch(() => {})
}

const childrenOf = (token: Token) => ('tokens' in token ? token.tokens : undefined)
const textOf = (token: Token) => ('text' in token ? String(token.text) : token.raw)

function inline(tokens: Token[] = []): ReactNode {
  return tokens.map((token, index) => {
    const nested = childrenOf(token)
    const inner = nested ? inline(nested) : textOf(token)
    switch (token.type) {
      case 'strong':
        return <Text key={index} style={styles.bold}>{inner}</Text>
      case 'em':
        return <Text key={index} style={styles.italic}>{inner}</Text>
      case 'del':
        return <Text key={index} style={styles.struck}>{inner}</Text>
      case 'codespan':
        return <Text key={index} style={styles.code}>{inner}</Text>
      case 'br':
        return '\n'
      // Obraz z sieci mógłby zdradzić treść rozmowy obcemu serwerowi, więc pokazujemy sam link.
      case 'image':
      case 'link':
        return (
          <Text key={index} style={styles.link} accessibilityRole="link" onPress={() => open(token.href)}>
            {inner || 'Obraz'}
          </Text>
        )
      default:
        return <Fragment key={index}>{inner}</Fragment>
    }
  })
}

function List({ list }: { list: Tokens.List }) {
  return (
    <View style={styles.list}>
      {list.items.map((item, index) => (
        <View key={index} style={styles.item}>
          <Text style={[styles.text, styles.marker]}>
            {item.task ? (item.checked ? '☑' : '☐') : list.ordered ? `${Number(list.start || 1) + index}.` : '•'}
          </Text>
          <View style={styles.itemBody}><Blocks tokens={item.tokens} /></View>
        </View>
      ))}
    </View>
  )
}

function Table({ table }: { table: Tokens.Table }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
      {table.header.map((head, column) => (
        <View key={column}>
          {[head, ...table.rows.map((row) => row[column])].map((cell, row) => (
            <Text key={row} numberOfLines={1} style={[styles.text, styles.cell, row === 0 && styles.bold]}>
              {inline(cell.tokens)}
            </Text>
          ))}
        </View>
      ))}
    </ScrollView>
  )
}

function Blocks({ tokens }: { tokens: Token[] }) {
  return tokens.map((token, index) => {
    const nested = childrenOf(token)
    switch (token.type) {
      case 'space':
      case 'def':
      case 'checkbox':
        return null
      case 'heading':
        return <Text key={index} style={[styles.text, styles.heading]}>{inline(nested)}</Text>
      case 'code':
        return (
          <ScrollView key={index} horizontal showsHorizontalScrollIndicator={false} style={styles.block} contentContainerStyle={styles.blockBody}>
            <Text selectable style={styles.blockText}>{textOf(token)}</Text>
          </ScrollView>
        )
      case 'list':
        return <List key={index} list={token as Tokens.List} />
      case 'table':
        return <Table key={index} table={token as Tokens.Table} />
      case 'blockquote':
        return <View key={index} style={styles.quote}><Blocks tokens={nested ?? []} /></View>
      case 'hr':
        return <View key={index} style={styles.rule} />
      default:
        return <Text key={index} style={styles.text}>{nested ? inline(nested) : textOf(token)}</Text>
    }
  })
}

export const Markdown = memo(function Markdown({ text }: { text: string }) {
  return <View style={styles.root}><Blocks tokens={marked.lexer(text)} /></View>
})

const styles = StyleSheet.create({
  root: { gap: 12 },
  text: { color: colors.ink, fontFamily: fonts.regular, fontSize: 16, lineHeight: 23 },
  bold: { fontFamily: fonts.bold },
  italic: { fontStyle: 'italic' },
  struck: { textDecorationLine: 'line-through' },
  link: { textDecorationLine: 'underline' },
  heading: { fontFamily: fonts.bold, fontSize: 18, lineHeight: 25 },
  code: { fontFamily: mono, fontSize: 14, backgroundColor: colors.pressed },
  block: { flexGrow: 0, borderRadius: 14, backgroundColor: colors.pressed },
  blockBody: { padding: 14 },
  blockText: { color: colors.ink, fontFamily: mono, fontSize: 13, lineHeight: 20 },
  list: { gap: 5 },
  item: { flexDirection: 'row', gap: 8 },
  itemBody: { flexShrink: 1, gap: 6 },
  marker: { minWidth: 14, color: colors.muted },
  quote: { gap: 8, paddingLeft: 12, borderLeftWidth: 2, borderLeftColor: colors.edge },
  rule: { height: 1, backgroundColor: colors.edge },
  cell: { paddingVertical: 7, paddingRight: 18, borderBottomWidth: 1, borderBottomColor: colors.edge },
})
