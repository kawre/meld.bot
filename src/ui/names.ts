/** Łączy klasy, pomijając brakujące. */
export const names = (...all: (string | undefined)[]) => all.filter(Boolean).join(' ')
