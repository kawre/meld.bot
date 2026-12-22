// Tymczasowe kuleczki w miejscu awatarów. Podmiana wymaga zmian tylko w tym pliku:
// - inne kolory lub liczba: tablica `colors`,
// - własna grafika: wrzuć plik do public/ i w `Ball` zamiast <span> zwróć
//   <img className={className} src="/awatar.png" width={size} height={size} alt="" />
const colors = ['#a58bff', '#56d6b0', '#ff8ea8', '#ffb547']

type Props = { size: number; color?: string; /** Model właśnie odpowiada. */ busy?: boolean }

/** Pojedynczy awatar: plakietka z nazwą, wskaźnik myślenia i ekran startowy. */
export function Ball({ size, color = colors[0], busy = false }: Props) {
  const className = busy ? 'ball is-busy' : 'ball'
  return <span className={className} style={{ width: size, height: size, background: color }} aria-hidden="true" />
}

/** Ekran startowy nowej rozmowy. */
export function Balls() {
  return (
    <div className="balls">
      {colors.map((color) => (
        <Ball key={color} size={44} color={color} />
      ))}
    </div>
  )
}
