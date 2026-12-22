// Ustawienia ze zmiennych środowiskowych: tylko do odczytu, dla serwera i trybu dev.

/** @returns {import('../core/ports.js').Settings} */
export function createEnvSettings(env, providers) {
  const read = ({ fields }) =>
    Object.fromEntries(fields.filter((field) => field.env).map((field) => [field.name, env[field.env] ?? '']))
  const values = Object.fromEntries(providers.map((provider) => [provider.id, read(provider)]))
  return { load: () => ({ provider: env.MELDBOT_PROVIDER, values }) }
}
