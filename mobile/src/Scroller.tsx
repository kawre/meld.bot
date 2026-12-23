import { useCallback } from 'react'
import { KeyboardChatScrollView } from 'react-native-keyboard-controller'
import type { ScrollerProps } from './scroller-types'

/** Android: the library adds space for the keyboard, and we add it for the card. iPhone has Scroller.ios.tsx. */
export function Scroller({ ref, scroller, rise, pinned: _pinned, onInset, ...props }: ScrollerProps) {
  const attach = useCallback((node: (ScrollerProps['scroller']['current'] & object) | null) => {
    // FlatList passes its own ref, and only the view itself can scroll to the end with an inset.
    scroller.current = node
    if (typeof ref === 'function') ref(node)
    else if (ref) ref.current = node
  }, [ref, scroller])
  return (
    <KeyboardChatScrollView
      automaticallyAdjustContentInsets={false}
      contentInsetAdjustmentBehavior="never"
      {...props}
      ref={attach}
      offset={rise?.lift}
      extraContentPadding={rise?.card}
      onContentInsetChange={({ bottom }) => onInset(bottom)}
    />
  )
}
