import { useCallback } from 'react'
import Animated, { makeMutable, useAnimatedProps, useAnimatedReaction, useAnimatedRef, useScrollOffset, useSharedValue } from 'react-native-reanimated'
import type { ScrollerProps } from './scroller-types'
import { stick } from './stick'

const NOTHING = makeMutable(0)
const NEVER = makeMutable(false)
/** Kolejne klatki jednego ruchu, w milisekundach. */
const MOTION = 100

/**
 * Lista nie zmienia rozmiaru: karta i klawiatura dokładają jej miejsca na dole. Miejsce i przewinięcie zmieniają się
 * w tej samej klatce co karta, więc ostatnia wiadomość trzyma się jej jak przyklejona.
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
      // Zmierzone przewinięcie spóźnia się o klatkę, więc w trakcie ruchu liczy się ostatni cel.
      scroll: at - aim.value.at < MOTION && !touching.value ? aim.value.y : scroll.value,
      content: size.value.content,
      view: size.value.view,
      before,
      now,
      pinned: pinned.value,
      touching: touching.value,
    })
    // Widok pomija cel równy poprzedniemu, a czytelnik mógł w międzyczasie odjechać.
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
    // FlatList podaje własny ref, a przewijanie na koniec z odstępem umie tylko sam widok.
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
