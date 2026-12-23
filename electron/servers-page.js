const find = (selector) => document.querySelector(selector)
const problem = find('#problem')

function show(message) {
  problem.textContent = message ?? ''
  problem.hidden = !message
}
async function call(name, value) {
  const { value: result, error } = await window.servers.call(name, value)
  if (error) show(error)
  return result
}

/** Nazwy i adresy wpisujemy jako tekst, nigdy jako HTML. */
function make(tag, { className = '', text = '', onClick } = {}, ...children) {
  const node = document.createElement(tag)
  node.className = className
  node.textContent = text
  if (onClick) node.addEventListener('click', onClick)
  node.append(...children)
  return node
}

async function draw() {
  const { servers, current, problem: reason } = await call('list')
  if (reason) show(reason)
  find('#list').replaceChildren(...servers.map(({ id, name, url }) => {
    const here = url.startsWith('app:')
    const pick = make('button', { className: 'pick', onClick: () => call('pick', id) },
      make('strong', { text: name }), make('small', { text: here ? 'Działa, gdy aplikacja jest otwarta' : url }))
    if (id === current) return make('li', {}, pick, make('span', { className: 'current', text: 'Otwarty' }))
    if (here) return make('li', {}, pick)
    const remove = make('button', { className: 'remove', text: 'Usuń', onClick: () => call('remove', id).then(draw) })
    remove.setAttribute('aria-label', `Usuń z listy: ${name}`)
    return make('li', {}, pick, remove)
  }))
}

find('form').addEventListener('submit', async (event) => {
  event.preventDefault()
  const button = find('form button')
  button.disabled = true
  show()
  await call('add', find('#address').value)
  button.disabled = false
})
void draw()
