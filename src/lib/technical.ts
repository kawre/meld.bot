import { fromServer, t } from '../i18n/index.ts'

const SCRIPT = /^The script failed(?: \(exit [^)]*\)|:)/
const TECHNICAL = /[{[]\s*["{]|\n\s+at \S|Traceback|<\/?[a-z][^>]*>|\bAPI Error\b|\b[A-Za-z]*(?:Error|Exception):|\bE(?:CONN[A-Z]+|NOTFOUND|TIMEDOUT|PIPE|ACCES|NOENT)\b/

export function plainProblem(problem: string): { text: string; technical?: string } {
  if (SCRIPT.test(problem)) return { text: t('The script did not work.'), technical: problem }
  if (!TECHNICAL.test(problem)) return { text: fromServer(problem) }
  const name = /^([\p{L}\d][\p{L}\d .-]{0,39}): /u.exec(problem)?.[1]
  const known = name && !/(?:Error|Exception)$/.test(name)
  return { text: known ? t('{name} ran into a problem.', { name }) : t('Something went wrong'), technical: problem }
}

export function plainAction(app: string, action: string) {
  const words = action.toLowerCase().split(/[_\s]+/).filter(Boolean)
  const prefix = app.toLowerCase().replace(/[^\p{L}\d]/gu, '')
  const own = words.findIndex((_, at) => words.slice(0, at + 1).join('') === prefix)
  const said = words.slice(own + 1).join(' ') || words.join(' ')
  return said.charAt(0).toUpperCase() + said.slice(1)
}
