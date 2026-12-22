import { useCallback } from 'react'
import { KeyboardChatScrollView } from 'react-native-keyboard-controller'
import type { ScrollerProps } from './scroller-types'

/** Android: biblioteka sama dokłada miejsce na klawiaturę, a my na kartę. iPhone ma Scroller.ios.tsx. */
export function Scroller({ ref, scroller, rise, pinned: _pinned, onInset, ...props }: ScrollerProps) {
  const attach = useCallback((node: (ScrollerProps['scroller']['current'] & object) | null) => {
    // FlatList podaje własny ref, a przewijanie na koniec z odstępem umie tylko sam widok.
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
