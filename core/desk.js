// What the agent can do inside Meldbot during one reply: read a skill, show a picture, a feeling or a status, react to the user's message and name the chat.
// What it can do to Meldbot itself is in control.js.
import { createChannel } from './channel.js'
import { readChoice, SHOW_CHOICE } from './choice.js'
import { readEmoji } from './emoji.js'
import { isMemory } from './files.js'
import { createAlbum } from './pictures.js'
import { isPlain } from './plain.js'
import { ChatError } from './ports.js'
import { findSkill } from './skills.js'
import { NAMING } from './title.js'
import { describeOwn, isRoutine, showGiven, titleOf } from './trail.js'
import { isPassword, OPEN_FILE, readTokenRequest, REQUEST_TOKEN, REVEAL_TOKEN, showTokenRequest, toolsFor, USE_TOKEN, writeAnswer } from './tokens.js'

/** Longer ones do not fit in the sidebar. */
const MAX_TITLE = 32
const MAX_STATUS = 80
/** Enough for real work, too few for a loop to fill the vault's log. */
const MAX_TOKEN_USES = 100
const MAX_TOKEN_REQUESTS = 5
const MAX_WRONG_PASSWORDS = 5

const READ_SKILL = {
  name: 'read_skill',
  description: 'Returns the full instructions of one of your skills. Your list says only when each one is useful, so read the skill before you start a task it fits.',
  inputSchema: { type: 'object', properties: { name: { type: 'string', description: 'The name of the skill, from your list.' } }, required: ['name'] },
}
/** What an agent can feel; a look draws each in its own way, and one it does not know as usual work. */
export const FEELINGS = ['happy', 'excited', 'curious', 'surprised', 'focused', 'worried', 'sad']
const EXPRESS = {
  name: 'express',
  description:
    'Shows the user how you feel about what just happened, through your moving dots. Call it together with another tool, never on its own.',
  inputSchema: { type: 'object', properties: { feeling: { type: 'string', enum: FEELINGS, description: 'The one closest to what you feel.' } }, required: ['feeling'] },
}
const SHOW_STATUS = {
  name: 'show_status',
  description:
    'Shows the user a few words beside your moving dots: what you are doing right now. Each one replaces the last. Call it together with the first tool of a step, never on its own; an answer without other tools needs none.',
  inputSchema: {
    type: 'object',
    properties: { status: { type: 'string', description: 'Two to six everyday words in the language of the user, without a full stop and without names of tools, files or commands. E.g. "Comparing three sources".' } },
    required: ['status'],
  },
}
const REACT = {
  name: 'react',
  description:
    'Puts one emoji on the latest message of the user, as a person does in a messenger. When the user shares good news, thanks you or makes you laugh, call it before you answer. Most other messages get none. It never replaces an answer: always answer in words as well.',
  inputSchema: { type: 'object', properties: { emoji: { type: 'string', description: 'Exactly one emoji, e.g. "🎉".' } }, required: ['emoji'] },
}
const RENAME_CHAT = {
  name: 'rename_chat',
  description:
    'Gives this thread a short title. A new one gets one by itself, so use it only when the user asks or the main topic of the thread has changed for good, never for a passing question or a side errand. A thread with a purpose keeps its title as long as that purpose holds. It works once in a reply, and not when the user has named the thread.',
  inputSchema: {
    type: 'object',
    properties: { title: { type: 'string', description: `Only ${NAMING}.` } },
    required: ['title'],
  },
}

/** Tells the agent why a tool did nothing. The user does not see it, so it is not translated. */
const refuse = (text) => new Error(text)
const heldName = (held, given) => held.find(({ name }) => name.toLowerCase() === String(given).trim().toLowerCase())?.name ?? ''

/**
 * @param {object} options
 * @param {import('./ports.js').Tools} options.tools
 * @param {string} options.thread the open chat
 * @param {boolean} [options.once] the question comes from outside a chat, so nobody returns to its tools
 * @param {string} options.agent whose tools these are: the agent or the workflow editor
 * @param {import('./skills.js').Skill[]} options.skills
 * @param {AbortSignal} options.signal
 * @param {(action: import('./actions.js').Action) => void} options.onAction
 * @param {(agent: string, feeling: string) => void} options.onFeeling
 * @param {(agent: string, status: string) => void} options.onStatus an empty one removes the previous one
 * @param {import('./ports.js').Pictures} [options.pictures] missing when pictures cannot be shown here
 * @param {ReturnType<import('./files.js').createFiles>} [options.files] missing when files cannot be kept here
 * @param {import('./ports.js').TokenVault} [options.tokens]
 * @param {{tools(linked: object[][]): object[], call(linked: object[][], name: string, input: object, stop: AbortSignal): Promise<string>}} [options.outside] the user's connected apps and other programs
 * @param {ReturnType<import('./locked.js').createLocked>} [options.locked]
 * @param {(value: string) => void} [options.onSecret] a token whose text the agent has just been given
 * @param {(text: string) => string} [options.hide] takes such tokens out of what goes elsewhere
 * @param {ReturnType<ReturnType<import('./control.js').createControl>['open']>} [options.app] tools for the app itself
 * @param {(title: string) => boolean} [options.onTitle] false when the user has named the chat; missing where the title stays
 * @param {(agent: string, emoji: string) => void} [options.onReact] puts a reaction on the user's latest message
 */
export function createDesk({ tools, thread, chat, local, once, agent, skills, signal, onAction, onFeeling, onStatus, onTitle, onReact, onChoice, app, outside, files, recall, pictures, tokens, locked, onSecret, onRecord = () => {}, permit = async () => true, guard, hide = (text) => text }) {
  const links = []
  let reads = 0
  let named = false
  let saves = 0
  let uses = 0
  let requested = 0
  let wrong = 0
  let calls = 0
  const over = new AbortController()
  let hang = () => {}
  const album = pictures && createAlbum(pictures, (part) => hang(part))

  function readSkill({ name }) {
    const skill = findSkill(skills, String(name ?? ''))
    if (!skill) throw refuse('You have no such skill.')
    onAction({ id: `skill-${++reads}`, agent, kind: 'skill', detail: skill.name, state: 'done' })
    return skill.text
  }

  function useFiles(tool, input) {
    if (local && tool !== 'read_file' && isMemory(input?.name)) throw refuse('The user keeps this thread to itself, so nothing said here goes to your memory. They can change it in the settings of the thread, with the switch "Keep only in this thread".')
    const { file, text, image } = files.call(agent, tool, input, chat)
    if (file) onAction({ id: `file-${++saves}`, agent, kind: 'files', detail: file.name, state: 'done' })
    return image ? { image } : text
  }

  function lookBack(input) {
    const found = recall.call(input)
    return typeof found === 'string' ? hide(found) : found
  }

  /** The vault decides. It hears from us who asks. */
  async function useToken(held, tool, input, stop) {
    if (uses >= MAX_TOKEN_USES) throw refuse('No more uses of tokens in this reply. Finish with what you have.')
    const id = `token-${++uses}`
    const { token, url, method, headers, body } = Object(input)
    // Only a name from the user, because the agent can write anything here.
    const detail = heldName(held, token)
    const report = (state) => onAction({ id, agent, kind: 'token', detail, state })
    const claim = { agent, token }
    report('working')
    try {
      let answer
      if (tool === REVEAL_TOKEN.name) {
        answer = (await tokens.reveal(claim)).value
        onSecret(answer)
      } else answer = writeAnswer(await tokens.use({ ...claim, url, method, headers, body }, AbortSignal.any([signal, over.signal, stop])))
      report('done')
      return answer
    } catch (error) {
      report('failed')
      throw refuse(error instanceof ChatError ? error.message : 'The vault could not do this.')
    }
  }

  async function openFile(held, input, stop) {
    if (uses >= MAX_TOKEN_USES || wrong >= MAX_WRONG_PASSWORDS) throw refuse('No more locked files in this reply. Finish with what you have.')
    const id = `token-${++uses}`
    const place = locked.where(input)
    const claim = { agent, token: input.password, file: place.name }
    const name = heldName(held.filter(isPassword), input.password)
    if (!name) {
      await tokens.unlock(claim)
      throw refuse('You have no such password.')
    }
    if (!isPlain(place.shown)) throw refuse('The path has invisible characters, which the user could not see.')
    const changes = [{ label: 'Password', value: name }, { label: 'File', value: place.shown }]
    const agreed = await permit({ title: titleOf(OPEN_FILE.name), detail: changes.map(({ label, value }) => `${label}: ${value}`).join('\n\n'), once: true, changes }, stop)
    if (stop.aborted) throw refuse('The reply has ended.')
    if (!agreed) throw refuse('The user did not agree. Do not try again unless the user asks for it.')
    const report = (state) => onAction({ id, agent, kind: OPEN_FILE.name, detail: place.name, state })
    report('working')
    try {
      const opened = await locked.open(agent, place, input, async () => (await tokens.unlock(claim)).value, stop)
      report('done')
      return opened
    } catch (error) {
      report('failed')
      if (error.code !== 'wrong-password') throw error
      wrong++
      throw refuse(`The saved password "${name}" does not open this file. If the user has another one, ask for it with request_token under a new name.`)
    }
  }

  async function requestToken(held, input, stop) {
    const asked = readTokenRequest(input)
    const { kind, name, about, hosts } = asked
    if (held.some((one) => one.name.toLowerCase() === name.toLowerCase())) throw refuse('You already have a token or a password with this name. If it no longer works, the user can replace it in the server settings, on the page "Vault".')
    if (++requested > MAX_TOKEN_REQUESTS) throw refuse('No more requests for tokens in this reply. Finish with what you have.')
    if ((await tokens.show()).state !== 'on') throw refuse('The vault cannot be opened now. The user can check it in the server settings, on the page "Vault".')
    let saved = false
    const enter = async (value) => {
      const { rev } = await tokens.show()
      await tokens.save({ ...asked, agents: [agent], reveal: false, value, rev })
      held.push({ ...(kind && { kind }), name, about, hosts, reveal: false })
      saved = true
    }
    const changes = showTokenRequest(asked)
    await permit({
      title: titleOf(REQUEST_TOKEN.name, input), detail: changes.map(({ label, value }) => `${label}: ${value}`).join('\n\n'), once: true, changes, enter,
      ...(kind && { password: true }),
      note: kind ? 'The password goes straight to the vault. Meld Bot can open files with it, but neither it nor the chat gets its text.' : 'The token goes straight to the vault. Meld Bot can use it, but neither it nor the chat gets its text.',
    }, stop)
    if (saved) return `The user saved it in the vault as ${JSON.stringify(name)}. Use it with ${kind ? OPEN_FILE.name : USE_TOKEN.name}.`
    if (stop.aborted) throw refuse('The reply has ended.')
    throw refuse('The user did not enter it, so nothing was saved. Do not ask again unless the user wants it.')
  }

  const waitsForTap = (tool, input) => tool === album?.tool.name && (!pictures.free || Boolean(Object(input).file))

  function express({ feeling }) {
    if (!FEELINGS.includes(feeling)) throw refuse(`Pick one of: ${FEELINGS.join(', ')}.`)
    onFeeling(agent, feeling)
    return 'Shown.'
  }

  function showStatus({ status }) {
    const text = typeof status === 'string' ? status.replace(/\s+/g, ' ').trim() : ''
    if (!text) throw refuse('The status is empty.')
    onStatus(agent, [...text].slice(0, MAX_STATUS).join(''))
    return 'Shown.'
  }

  function react({ emoji }) {
    const value = readEmoji(emoji)
    if (!value) throw refuse('Give exactly one emoji.')
    onReact(agent, value)
    return 'The user sees your reaction, so do not mention it. Answer in words as well.'
  }

  function renameChat({ title }) {
    const next = typeof title === 'string' ? title.replace(/\s+/g, ' ').trim() : ''
    if (!next) throw refuse('The title is empty.')
    if (next.length > MAX_TITLE) throw refuse(`Too long: ${next.length} characters, at most ${MAX_TITLE}. Name only the area or topic, in one to three words.`)
    if (named) throw refuse('You have already renamed the chat in this reply.')
    if (!onTitle(next)) throw refuse('The user named this chat, or this is the name of a former agent, so the title stays.')
    named = true
    onAction({ id: 'title', agent, kind: 'title', detail: next, state: 'done' })
    return 'Renamed. The user sees it, so do not mention it.'
  }

  function showChoice(input) {
    const problem = onChoice(readChoice(input))
    if (problem) throw refuse(problem)
    return 'Shown. End your reply now, without repeating the question or the answers. The pick comes as the next message from the user.'
  }

  function end() {
    over.abort()
    for (const link of links.splice(0)) link.close()
  }
  signal.addEventListener('abort', end, { once: true })

  return {
    /**
     * Opens the tools. The address stays the same in later replies in this chat, for programs that keep a session.
     * `held` are the tokens and `linked` the connected apps and programs the agent may use.
     */
    async open(held = [], linked = []) {
      const own = app?.tools ?? []
      const apart = outside?.tools(linked) ?? []
      const list = [READ_SKILL, SHOW_STATUS, EXPRESS, ...(onReact ? [REACT] : []), ...(onTitle ? [RENAME_CHAT] : []), ...(onChoice ? [SHOW_CHOICE] : []), ...(recall ? [recall.tool] : []), ...(files?.tools ?? []), ...(album ? [album.tool] : []), ...(tokens ? toolsFor(held, Boolean(locked)) : []), ...apart, ...own]
      async function answer(name, input, stop, note) {
        if (name === READ_SKILL.name) return readSkill(input)
        if (name === SHOW_STATUS.name) return showStatus(input)
        if (name === EXPRESS.name) return express(input)
        if (onReact && name === REACT.name) return react(input)
        if (onTitle && name === RENAME_CHAT.name) return renameChat(input)
        if (onChoice && name === SHOW_CHOICE.name) return showChoice(hide(Object(input)))
        if (recall && name === recall.tool.name) return lookBack(input)
        // An address can carry a token out.
        if (album && name === album.tool.name) return album.show(agent, hide(Object(input)), stop)
        if (files?.tools.some((tool) => tool.name === name)) return useFiles(name, input)
        if (tokens && [USE_TOKEN.name, REVEAL_TOKEN.name].includes(name)) return useToken(held, name, input, stop)
        if (tokens && locked && name === OPEN_FILE.name) return openFile(held, hide(Object(input)), stop)
        if (tokens && name === REQUEST_TOKEN.name) return requestToken(held, hide(Object(input)), stop)
        // Without tokens the agent has read: the user could not see them in what is sent.
        if (apart.some((tool) => tool.name === name)) return outside.call(linked, name, hide(Object(input)), stop)
        // What the user is asked about is what gets saved, and a token must not end up in the instructions.
        if (own.some((tool) => tool.name === name)) return app.call(name, hide(Object(input)), stop, note)
        throw refuse('There is no such tool.')
      }
      /** Every tool goes through here: the user agrees when the mode needs it, and sees what was done and what came of it. */
      async function call(name, input, stop) {
        const known = list.some((tool) => tool.name === name)
        const about = known && describeOwn(name, input)
        if (!about) return answer(name, input, stop)
        const id = `tool-${++calls}`
        // It belongs to this action alone, so a request made with it says whose it is.
        const only = AbortSignal.any([signal, over.signal, stop])
        guard?.watch(only, (state) => onRecord({ id, agent, state }))
        onRecord({ id, agent, ...about, state: 'working', input })
        try {
          if (guard?.strict && isRoutine(name) && !waitsForTap(name, input)) {
            const changes = showGiven(Object(input))
            const agreed = await permit({ title: titleOf(name, input), detail: changes.map(({ label, value }) => `${label} ${value}`).join('\n\n'), once: true, changes, routine: true }, only)
            if (only.aborted) throw refuse('The reply has ended.')
            if (!agreed) throw refuse('The user did not agree. Do not try again unless the user asks for it.')
          }
          const result = await answer(name, input, only, (more) => onRecord({ id, agent, ...more }))
          onRecord({ id, agent, state: 'done', result: name === REVEAL_TOKEN.name || result?.image ? undefined : result?.parts ? result.parts.map(({ text }) => text).filter(Boolean).join('\n') : result })
          return result
        } catch (error) {
          onRecord({ id, agent, state: 'failed', result: error.message })
          throw error
        }
      }
      const link = await tools.open(`${thread}|${agent}`, { list, call }, { once })
      links.push(link)
      if (signal.aborted) end()
      return { url: link.url, list }
    },
    /** A picture from the model's program itself. */
    onPicture: album?.add,
    /** Adds pictures to the reply. */
    join(talk) {
      const out = createChannel()
      hang = out.push
      async function pump() {
        for await (const part of talk) out.push(part)
      }
      return {
        async open() {
          await talk.open().catch((error) => {
            end()
            throw error
          })
          return this
        },
        steer: (message) => talk.steer(message),
        [Symbol.asyncIterator]() {
          void pump().then(() => out.close(), out.close).finally(end)
          return out[Symbol.asyncIterator]()
        },
      }
    },
  }
}
