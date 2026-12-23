/** Joins classes, skipping missing ones. */
export const names = (...all: (string | undefined)[]) => all.filter(Boolean).join(' ')
