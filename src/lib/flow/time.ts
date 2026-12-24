export const lasted = (time: number) => (time < 60_000 ? `${Math.max(0.1, Math.round(time / 100) / 10)} s` : `${Math.floor(time / 60_000)} min ${Math.round((time % 60_000) / 1000)} s`)
