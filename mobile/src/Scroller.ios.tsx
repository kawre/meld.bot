import { useCallback } from 'react'
import Animated, { makeMutable, useAnimatedProps, useAnimatedReaction, useAnimatedRef, useScrollOffset, useSharedValue } from 'react-native-reanimated'
import type { ScrollerProps } from './scroller-types'
import { stick } from './stick'

const NOTHING = makeMutable(0)
const NEVER = makeMutable(false)
/** Consecutive frames of one movement, in milliseconds. */
const MOTION = 100

/**
 * The list does not change size: the card and keyboard add space at its bottom. The space and scroll position change
 * in the same frame as the card, so the last message sticks to it as if glued.
 */
export function Scroller({ ref, scroller, rise, pinned, onInset: _onInset, scrollIndicatorInsets, onLayout, onContentSizeChange, ...props }: ScrollerProps) {
  const view = useAnimatedRef<Animated.ScrollView>()
  const floor = rise?.floor ?? NOTHING
  const touching = rise?.touching ?? NEVER
  const scroll = useScrollOffset(view)
  const size = useSharedValue({ content: 0, view: 0 })
  const aim = useSharedValue({ y: 0, at: 0 })

  useAnimatedReaction(() => floor.value, (now, before) => {
    if (before === null || now === before || size.value.view === 0) return
    const at = Date.now()
    const next = stick({
      // The measured scroll position lags by a frame, so during movement the last target counts.
      scroll: at - aim.value.at < MOTION && !touching.value ? aim.value.y : scroll.value,
      content: size.value.content,
      view: size.value.view,
      before,
      now,
      pinned: pinned.value,
      touching: touching.value,
    })
    // The view skips a target equal to the previous one, and the reader may have scrolled away in the meantime.
    if (next !== null) aim.value = { y: next === aim.value.y ? next + 0.01 : next, at }
  }, [floor, touching])

  const top = scrollIndicatorInsets?.top ?? 0
  const animatedProps = useAnimatedProps(() => ({
    contentInset: { top: 0, left: 0, right: 0, bottom: floor.value },
    scrollIndicatorInsets: { top, left: 0, right: 0, bottom: floor.value },
    contentOffset: { x: 0, y: aim.value.y },
  }), [floor, top])

  const attach = useCallback((node: Animated.ScrollView | null) => {
    if (node) view(node)
    // FlatList passes its own ref, and only the view itself can scroll to the end with an inset.
    scroller.current = node
    if (typeof ref === 'function') ref(node)
    else if (ref) ref.current = node
  }, [ref, scroller, view])

  return (
    <Animated.ScrollView
      automaticallyAdjustContentInsets={false}
      contentInsetAdjustmentBehavior="never"
      {...props}
      ref={attach}
      animatedProps={animatedProps}
      onLayout={(event) => {
        const { height } = event.nativeEvent.layout
        size.modify((now) => {
          'worklet'
          now.view = height
          return now
        })
        onLayout?.(event)
      }}
      onContentSizeChange={(width, height) => {
        size.modify((now) => {
          'worklet'
          now.content = height
          return now
        })
        onContentSizeChange?.(width, height)
      }}
    />
  )
}
