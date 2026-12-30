const WORDS = new Set('False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield input main meldbot start step agent check ask end sh'.split(' '))
const quote = (text) => (text.includes('\n') ? `"""${text.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"""` : JSON.stringify(text))

/** A workflow from before there was code, written as main.py. */
export function toCode({ steps, links }) {
  const names = new Map([['start', 'start']])
  for (const { id, title } of steps) {
    if (names.has(id)) continue
    let stem = title.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40)
    if (!/^[a-z]/.test(stem) || WORDS.has(stem)) stem = `step_${stem}`.replace(/_$/, '')
    let name = stem
    for (let number = 2; [...names.values()].includes(name); number++) name = `${stem}_${number}`
    names.set(id, name)
  }
  const order = []
  const put = (id) => {
    if (order.includes(id)) return
    for (const { from } of links.filter(({ to }) => to === id)) put(from)
    order.push(id)
  }
  for (const { id } of steps) put(id)
  const lines = ['from meldbot import *']
  for (const { kind, title, text, id } of order.map((id) => steps.find((step) => step.id === id))) {
    if (kind === 'start') {
      if (text) lines.push(`start(${quote(text)})`)
      continue
    }
    const into = links.filter(({ to }) => to === id)
    const ways = into.map(({ from, when }) => names.get(from) + (when ? `.${when}` : ''))
    const after = `after=${ways.length === 1 ? ways[0] : `[${ways.join(', ') || 'start'}]`}`
    if (kind === 'script') {
      const takes = into.map(({ from }) => names.get(from)).map((name) => (name === 'start' ? 'input' : name))
      lines.push(`@step(title=${quote(title)}, ${after})\ndef ${names.get(id)}(${[...new Set(takes)].join(', ')}):\n    return sh(${quote(text)}, "\\n\\n".join(str(one) for one in [${[...new Set(takes)].join(', ')}] if one))`)
    } else lines.push(`${names.get(id)} = ${kind}(${[quote(title), quote(text), after].join(', ')})`)
  }
  return { 'main.py': `${lines.join('\n\n')}\n` }
}

export function withoutAgents(workflow) {
  const ids = [...new Set(workflow.steps.flatMap(({ agent }) => agent ?? []))]
  if (ids.length === 0) return workflow
  const steps = workflow.steps.map(({ agent, ...step }) => step)
  const main = workflow.files?.['main.py']
  if (main === undefined) return { ...workflow, steps }
  const by = `by=(["'])(?:${ids.join('|')})`
  const text = main
    .replace(new RegExp(`^([ \\t]*)${by}\\2,?[ \\t]*`, 'gm'), '$1')
    .replace(new RegExp(`,[ \\t]*${by}\\1`, 'g'), '')
  return { ...workflow, steps, files: { ...workflow.files, 'main.py': text } }
}
