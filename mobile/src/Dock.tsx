import { type ReactNode, type Ref, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { StyleSheet } from 'react-native'
import Animated, { useAnimatedStyle } from 'react-native-reanimated'
import { withStarter } from '../../src/lib/skills'
import { markSpoken } from '../../src/lib/spokenText'
import { swapSpoken } from '../../src/lib/wav'
import type { Attachment } from '../../src/types'
import { Composer, type Draft } from './Composer'
import { useOpen, type useRise } from './useRise'

const EMPTY: Draft = { text: '', files: [], spoken: [] }
const rewrite = (draft: Draft, text: string, heard = false): Draft => ({ ...draft, text, spoken: markSpoken(draft.spoken, draft.text, text, heard) })
/** Unsent messages wait until the user returns to the chat. */
const drafts = new Map<string, Draft>()
const filled = ({ text, files }: Draft) => text !== '' || files.length > 0
export const hasDraft = (slot: string) => drafts.has(slot)

export type DockHandle = { write(text: string): void }

type Props = {
  ref?: Ref<DockHandle>
  /** The chat the draft belongs to. */
  slot: string
  agent: string
  busy: boolean
  think: boolean
  onThink(): void
  suggestion?: string
  background?: ReactNode
  inputId: string
  bottom: number
  rise: ReturnType<typeof useRise>
  onSend(draft: Draft): void
  onStop(): void
}

/** The message field at the bottom of the screen. It keeps the draft itself, so typing does not redraw the chat. */
export function Dock({ ref, slot, rise, bottom, onSend, ...props }: Props) {
  const [draft, setDraft] = useState(() => drafts.get(slot) ?? EMPTY)
  const [shown, setShown] = useState(slot)
  if (shown !== slot) {
    setShown(slot)
    setDraft(drafts.get(slot) ?? EMPTY)
  }
  useEffect(() => {
    if (filled(draft)) drafts.set(shown, draft)
    else drafts.delete(shown)
  }, [draft, shown])
  const place = useRef(slot)
  useEffect(() => {
    place.current = slot
  }, [slot])
  /** A file can be ready only after the user has moved to another chat. It belongs to the one it was picked in. */
  function edit(change: (files: Attachment[]) => Attachment[]) {
    if (place.current === slot) return setDraft((now) => ({ ...now, files: change(now.files) }))
    const left = drafts.get(slot)
    if (left) drafts.set(slot, { ...left, files: change(left.files) })
  }
  function speak(heard: string, before: string) {
    const add = (now: Draft) => rewrite(now, swapSpoken(now.text, before, heard), true)
    if (place.current === slot) setDraft(add)
    else drafts.set(slot, add(drafts.get(slot) ?? EMPTY))
  }
  function unsay(heard: string) {
    const left = drafts.get(slot)
    if (!left) return
    const next = rewrite(left, swapSpoken(left.text, heard, ''))
    if (filled(next)) drafts.set(slot, next)
    else drafts.delete(slot)
  }
  const write = (text: string) => setDraft((now) => rewrite(now, text))
  const starter = useRef('')
  useEffect(() => { starter.current = '' }, [slot])
  useImperativeHandle(ref, () => ({ write(next) {
    const previous = starter.current
    setDraft(now => rewrite(now, withStarter(now.text, previous, next)))
    starter.current = next
  } }), [])

  const [dictating, setDictating] = useState(false)
  const [open, onFocus] = useOpen(rise, filled(draft) || dictating)
  const { y } = rise
  const riding = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }))
  return (
    <Animated.View style={[styles.root, riding]} pointerEvents="box-none">
      <Composer
        {...props}
        slot={slot}
        draft={draft}
        bottom={bottom}
        open={open}
        spread={rise.spread}
        content={rise.content}
        onFocus={onFocus}
        onText={write}
        onSpeech={speak}
        onUnsaid={unsay}
        onDictating={setDictating}
        onFiles={edit}
        onSend={() => {
          onSend(draft)
          drafts.delete(slot)
          setDraft(EMPTY)
        }}
      />
    </Animated.View>
  )
}

const styles = StyleSheet.create({ root: { position: 'absolute', left: 0, right: 0, bottom: 0 } })
