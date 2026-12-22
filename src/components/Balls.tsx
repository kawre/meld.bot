// Tymczasowe kuleczki w miejscu awatarów. Podmiana wymaga zmian tylko w tym pliku:
// - inne kolory rozmów: tablica `colors` (przy kilku każda rozmowa dostaje jeden na stałe),
// - własna grafika: wrzuć plik do public/ i w `Ball` zamiast <span> zwróć
//   <img className={className} src="/awatar.png" width={size} height={size} alt="" />
//   (bez `color` to główny Meld Bot, z `color` konkretna rozmowa)
const colors = ['#f69412']

/** Każda rozmowa ma stały kolor, wyliczony z jej identyfikatora. */
export const chatColor = (id: string) =>
  colors[[...id].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) >>> 0, 0) % colors.length]

type Props = { size: number; color?: string; /** Model właśnie odpowiada. */ busy?: boolean }

/** Awatar. Bez koloru jest biały: to główny Meld Bot. */
export function Ball({ size, color, busy = false }: Props) {
  const className = `ball${color ? '' : ' is-main'}${busy ? ' is-busy' : ''}`
  return <span className={className} style={{ width: size, height: size, background: color }} aria-hidden="true" />
}

/** Ekran startowy nowej rozmowy. */
export function Welcome() {
  return (
    <div className="welcome">
      <Ball size={88} />
      <h1>Meld Bot</h1>
    </div>
  )
}
