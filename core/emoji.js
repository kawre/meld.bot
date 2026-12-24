// The check of a reaction, on the server only: the phone's JavaScript engine cannot read this kind of pattern.

const ONE = /^\p{RGI_Emoji}$/v
/** The longest joined emoji are shorter than this. */
const LONGEST = 24

/** Exactly one emoji in its standard form, or null. Some keyboards and models leave out the invisible "emoji style" mark, or add one too many. */
export function readEmoji(value) {
  if (typeof value !== 'string' || value.length > LONGEST) return null
  return [value, `${value}\uFE0F`, value.replace(/\uFE0F$/, '')].find((form) => ONE.test(form)) ?? null
}
