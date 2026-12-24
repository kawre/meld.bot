/** Characters nobody sees, or that change the direction of a text. Two of them join emoji and letters, so they are fine. */
const HIDDEN = /[[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\u115F\u1160\u2800\u3164\uFFA0]--[\n\r\t\u200C\u200D]]|\r(?!\n)/v
/** Empty space that could push the rest of a text out of view. */
const GAP = /(?:[^\S\n]*\n){6,}|[^\S\n]{40,}/

export const isPlain = (text) => !HIDDEN.test(text) && !GAP.test(text)
