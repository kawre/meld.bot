import * as Clipboard from 'expo-clipboard'
import { marked, type Token, type Tokens } from 'marked'
import { Fragment, memo, type ReactNode, useEffect, useState } from 'react'
import { Linking, Platform, ScrollView, StyleSheet, Text, View } from 'react-native'
import { t } from '../../src/i18n'
import { replyParts } from '../../src/lib/replyParts'
import { Icon } from './ui/Icon'
import { Label } from './ui/Label'
import { Press } from './ui/Press'
import { colors, type } from './theme'

const mono = Platform.select({ ios: 'Menlo', default: 'monospace' })

/** A model's reply must not open other apps through an arbitrary scheme. */
const isOpenable = (url: string) => /^(https?|mailto):/i.test(url)
function open(url: string) {
  if (isOpenable(url)) void Linking.openURL(url).catch(() => {})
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
      // An image from the web could reveal the chat to a stranger's server, so we only show the link.
      case 'image':
      case 'link':
        // E.g. a file on the agent's computer.
        if (!isOpenable(token.href)) return <Fragment key={index}>{inner || t('Image')}</Fragment>
        return (
          <Text key={index} style={styles.link} accessibilityRole="link" onPress={() => open(token.href)}>
            {inner || t('Image')}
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
          <Label muted style={styles.marker}>
            {item.task ? (item.checked ? '☑' : '☐') : list.ordered ? `${Number(list.start || 1) + index}.` : '•'}
          </Label>
          <View style={styles.itemBody}><Blocks tokens={item.tokens} /></View>
        </View>
      ))}
    </View>
  )
}

function Table({ table }: { table: Tokens.Table }) {
  return (
    <ScrollView horizontal style={styles.blockScroll}>
      {table.header.map((head, column) => (
        <View key={column}>
          {[head, ...table.rows.map((row) => row[column])].map((cell, row) => (
            <Label key={row} kind="subheadline" numberOfLines={1} style={[styles.cell, { textAlign: table.align[column] ?? 'left' }, row === 0 && styles.header]}>
              {cell.text ? inline(cell.tokens) : ' '}
            </Label>
          ))}
        </View>
      ))}
    </ScrollView>
  )
}

function Code({ language, code }: { language?: string; code: string }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1600)
    return () => clearTimeout(timer)
  }, [copied])
  return (
    <View style={styles.block}>
      <View style={styles.blockHead}>
        <Label kind="footnote" muted numberOfLines={1} style={styles.language}>{language}</Label>
        <Press
          label={copied ? t('Copied') : t('Copy')}
          style={styles.copy}
          onPress={() => void Clipboard.setStringAsync(code).then(() => setCopied(true), () => {})}
        >
          <Icon name={copied ? 'check' : 'copy'} size={16} color={copied ? colors.tint : colors.muted} />
        </Press>
      </View>
      <ScrollView horizontal style={styles.blockScroll} contentContainerStyle={styles.blockBody}>
        <Text selectable style={styles.blockText}>{code}</Text>
      </ScrollView>
    </View>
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
        return <Label key={index} kind="headline" accessibilityRole="header">{inline(nested)}</Label>
      case 'code':
        return <Code key={index} language={(token as Tokens.Code).lang?.trim().split(/\s+/)[0]} code={textOf(token)} />
      case 'list':
        return <List key={index} list={token as Tokens.List} />
      case 'table':
        return <Table key={index} table={token as Tokens.Table} />
      case 'blockquote':
        return <View key={index} style={styles.quote}><Blocks tokens={nested ?? []} /></View>
      case 'hr':
        return <View key={index} style={styles.rule} />
      default:
        return <Label key={index}>{nested ? inline(nested) : textOf(token)}</Label>
    }
  })
}

export function replyBlocks(text: string) {
  return replyParts(marked.lexer(text), ({ type }) => {
    if (type === 'space' || type === 'def' || type === 'checkbox') return null
    return type === 'table' || type === 'code' ? type : 'prose'
  }).map(({ kind, blocks }) => ({ kind, content: <Blocks tokens={blocks} /> }))
}

export const Markdown = memo(function Markdown({ text }: { text: string }) {
  return <View style={styles.root}><Blocks tokens={marked.lexer(text)} /></View>
})

const styles = StyleSheet.create({
  root: { gap: 10 },
  bold: { fontWeight: '600' },
  italic: { fontStyle: 'italic' },
  struck: { textDecorationLine: 'line-through' },
  link: { color: colors.tint, textDecorationLine: 'underline' },
  code: { fontFamily: mono, fontSize: type.subheadline.fontSize, backgroundColor: colors.pressed },
  block: { borderRadius: 12, borderCurve: 'continuous', backgroundColor: colors.pressed },
  blockHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingLeft: 12 },
  copy: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  language: { flexShrink: 1 },
  blockScroll: { maxWidth: '100%', flexGrow: 0 },
  blockBody: { paddingHorizontal: 12, paddingBottom: 12 },
  blockText: { color: colors.ink, fontFamily: mono, fontSize: type.footnote.fontSize, lineHeight: 20 },
  list: { gap: 5 },
  item: { flexDirection: 'row', gap: 8 },
  itemBody: { minWidth: 0, flexShrink: 1, gap: 6 },
  marker: { minWidth: 14 },
  quote: { gap: 8, paddingLeft: 12, borderLeftWidth: 2, borderLeftColor: colors.edge },
  rule: { height: StyleSheet.hairlineWidth, backgroundColor: colors.edge },
  header: { backgroundColor: colors.pressed, fontWeight: '600' },
  cell: { fontVariant: ['tabular-nums'], paddingVertical: 8, paddingHorizontal: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.edge },
})
