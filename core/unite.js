// Moves everything from the time of several agents to the only one there is now. Each part is done once and remembered, and the
// originals stay where they were, so nothing is lost when a part fails, or when an older version has to come back.
import { MEMORY_FILE, readName } from './files.js'
import { EDITOR } from './flow.js'
import { formerOf, LEAD } from './former.js'
import { LIMITS, MAX_NOTES, slugOf } from './skills.js'

const DOC = 'united'
const PAUSE = 60_000
const LONGEST = 60 * 60_000
const MAX_NAME = 100

/** One list of skills: the same ones once, and different ones with the same name side by side. */
export function uniteSkills(groups, newId) {
  const all = []
  const free = (name, owner) => {
    const taken = (wanted) => all.some((one) => slugOf(one.name) === slugOf(wanted))
    if (!taken(name)) return name
    const end = ` (${owner})`
    const first = `${name.slice(0, LIMITS.name - end.length)}${end}`
    let next = first
    for (let number = 2; taken(next); number++) next = `${first.slice(0, LIMITS.name - 4)} ${number}`
    return next
  }
  for (const { owner, skills } of groups) {
    for (const skill of skills ?? []) {
      if (all.some((one) => slugOf(one.name) === slugOf(skill.name) && one.text === skill.text)) continue
      all.push({ ...skill, id: all.some(({ id }) => id === skill.id) ? newId() : skill.id, name: free(skill.name, owner) })
    }
  }
  return all
}

/** The instructions of every former agent become a skill, and the agent's own ones join those that hold everywhere. */
export function uniteSettings(settings, newId) {
  const { agents = {}, shared = {} } = settings
  const names = formerOf(agents)
  const former = Object.keys(names).filter((id) => agents[id])
  const own = agents[LEAD]?.notes?.trim() ?? ''
  const common = shared.notes?.trim() ?? ''
  const joined = common.includes(own) ? common : [common, own].filter(Boolean).join('\n\n')
  const fits = joined.length <= MAX_NOTES
  const asSkill = (name, about, text) => [{ id: newId(), name: name.slice(0, LIMITS.name), about: about.slice(0, LIMITS.about), text }]
  const skills = uniteSkills([
    { owner: 'Meld Bot', skills: shared.skills },
    { owner: 'Meld Bot', skills: agents[LEAD]?.skills },
    ...(fits ? [] : [{ owner: 'Meld Bot', skills: asSkill('My earlier instructions', 'Always. The user wrote these instructions for you.', own) }]),
    { owner: 'editor', skills: agents[EDITOR]?.skills },
    ...former.flatMap((id) => {
      const { name, role } = names[id]
      const { notes, skills } = agents[id]
      return [
        { owner: name, skills },
        ...(notes?.trim() ? [{ owner: 'agent', skills: asSkill(name, `When the request is about: ${role}. Also when the user mentions ${name}, who used to do it.`, notes.trim()) }] : []),
      ]
    }),
  ], newId)
  return { notes: fits ? joined : common, skills }
}

/**
 * @param {object} options
 * @param {import('./ports.js').Store} options.store
 * @param {import('./ports.js').Settings} options.settings
 * @param {import('./ports.js').Shelf} [options.shelf]
 * @param {ReturnType<import('./memory.js').createMemory>} [options.memory]
 * @param {import('./ports.js').TokenVault} [options.tokens]
 * @param {import('./ports.js').AppStore} [options.apps]
 * @param {ReturnType<import('../server/adapters.js').openAdapters>} [options.adapters]
 */
export function createUnion({ store, settings, shelf, memory, tokens, apps, adapters, newId = () => crypto.randomUUID(), pause = PAUSE }) {
  let done = { settings: false, files: [], memory: [], tokens: false, apps: false, adapters: false, ...store.readDoc(DOC) }
  const former = Object.keys(formerOf(settings.load().agents))
  let timer
  let delay = pause
  let closed = false

  function keep(change) {
    done = { ...done, ...change }
    store.writeDoc(DOC, done)
  }

  function settle() {
    if (done.settings) return
    const saved = settings.load()
    if (saved.agents && settings.save) {
      const { notes, skills } = uniteSettings(saved, () => `skill-${newId().replace(/[^a-z0-9]/g, '').slice(0, 12)}`)
      settings.save({ ...saved, shared: { ...saved.shared, notes, skills, rev: (saved.shared?.rev ?? 0) + 1 } })
    }
    keep({ settings: true })
  }

  /** Ids stay the same, so that a copy interrupted halfway goes on where it stopped. */
  function copyFiles(id) {
    const { name: owner } = formerOf(settings.load().agents)[id]
    const mine = shelf.list(LEAD)
    const known = new Set(mine.map((one) => one.id))
    const names = new Set(mine.map(({ name }) => name.toLowerCase()))
    for (const file of shelf.list(id)) {
      if (known.has(file.id)) continue
      const wanted = file.name.toLowerCase() === MEMORY_FILE ? `Memory of ${owner}.md` : file.name
      const [, stem, end = ''] = /^(.+?)(\.[^.]*)?$/s.exec(wanted)
      let name = wanted
      for (let number = 1; names.has(name.toLowerCase()); number++) {
        const mark = ` (${owner}${number > 1 ? ` ${number}` : ''})`
        name = `${stem.slice(0, MAX_NAME - mark.length - end.length)}${mark}${end}`
      }
      shelf.put(LEAD, { ...file, name: safe(name) ? name : `${file.id}${end}` }, shelf.read(id, file.id))
      names.add(name.toLowerCase())
    }
  }
  const safe = (name) => {
    try {
      return Boolean(readName(name))
    } catch {
      return false
    }
  }
  function moveFiles() {
    if (!shelf) return true
    for (const id of former) {
      if (done.files.includes(id) || !shelf.holds(id)) continue
      if (shelf.state() !== 'on') return false
      copyFiles(id)
      keep({ files: [...done.files, id] })
    }
    return true
  }

  async function moveMemory() {
    if (!shelf || !memory) return true
    let whole = true
    for (const id of former) {
      if (done.memory.includes(id) || !shelf.holds(id)) continue
      if (shelf.state() !== 'on') return false
      const file = shelf.list(id).find(({ name, kind }) => name.toLowerCase() === MEMORY_FILE && kind === 'text')
      const text = file ? new TextDecoder().decode(shelf.read(id, file.id)).trim() : ''
      if (closed) return false
      if (!text || await memory.learn(text)) keep({ memory: [...done.memory, id] })
      else whole = false
    }
    return whole
  }

  /** What any agent could use, the only one can use now. What nobody could use stays off. */
  const lost = ({ agents = [] }) => agents.length > 0 && !agents.includes(LEAD)
  async function moveTokens() {
    if (!tokens || done.tokens) return true
    const { state, tokens: list = [], rev } = await tokens.show()
    if (state !== 'on') return false
    let now = rev
    for (const { id, kind, name, about, hosts, header, reveal, agents } of list.filter(lost)) {
      ;({ rev: now } = await tokens.save({ id, ...(kind && { kind }), name, about, hosts, header, reveal, agents: [LEAD, ...agents].slice(0, 100), rev: now }))
    }
    keep({ tokens: true })
    return true
  }
  async function moveApps() {
    if (!apps || done.apps) return true
    const { state, apps: list = [] } = await apps.show()
    if (state !== 'on') return false
    for (const { id } of list.filter(lost)) await apps.allow({ app: id, agent: LEAD, on: true })
    keep({ apps: true })
    return true
  }
  async function moveAdapters() {
    if (!adapters || done.adapters) return true
    for (const { id } of adapters.show().adapters.filter(lost)) await adapters.save({ id, agent: LEAD, on: true })
    keep({ adapters: true })
    return true
  }

  const attempt = async (work) => {
    try {
      return await work()
    } catch (error) {
      if (!closed) console.error(error)
      return false
    }
  }
  async function rest() {
    const all = await Promise.all([attempt(moveTokens), attempt(moveApps), attempt(moveAdapters), attempt(moveMemory)])
    const files = await attempt(moveFiles)
    if (closed || (files && all.every(Boolean))) return
    timer = setTimeout(() => void rest(), delay)
    timer.unref?.()
    delay = Math.min(delay * 2, LONGEST)
  }

  return {
    /** What has to be there before the first reply; the vault and the model may take longer and are asked again until they answer. */
    begin() {
      settle()
      try {
        moveFiles()
      } catch (error) {
        console.error(error)
      }
      return rest()
    },
    close() {
      closed = true
      clearTimeout(timer)
    },
  }
}
