// Dostawcy działający wszędzie: na serwerze PWA, w trybie dev i w Electronie.
import { createGrok } from './grok.js'

/** @returns {import('../core/ports.js').Provider[]} */
export const createProviders = ({ fetch } = {}) => [createGrok({ fetch })]
