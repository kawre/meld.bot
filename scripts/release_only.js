// Identify a release-please version bump, so CI can skip the tests for it.
//
//   node scripts/release_only.js <base> <head>

import { execFileSync } from 'node:child_process'

const MANIFEST = '.release-please-manifest.json'
// The version fields release-please owns, and how many there are of each. In
// package-lock.json only the version of meldbot itself may change;
// dependencies must still go through CI.
const FIELDS = {
  [MANIFEST]: [1, (v) => `^  "\\.": "${v}"$`],
  'package.json': [1, (v) => `^  "version": "${v}",$`],
  'package-lock.json': [2, (v) => `^( +)"name": "meldbot",\\n\\1"version": "${v}",$`],
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 2 ** 28 })

function releaseOnly(base, head) {
  const changed = git('diff', '--name-only', '-z', base, head).split('\0').slice(0, -1)
  if (changed.sort().join() !== [...Object.keys(FIELDS), 'CHANGELOG.md'].sort().join()) return false
  // Renames, additions, mode changes.
  if (git('diff', '--summary', base, head)) return false

  const version = (ref) => JSON.parse(git('show', `${ref}:${MANIFEST}`))['.']
  const [from, to] = [version(base), version(head)]
  if (from === to || !/^\d+\.\d+\.\d+$/.test(to)) return false

  return Object.entries(FIELDS).every(([path, [expected, pattern]]) => {
    let count = 0
    const bumped = git('show', `${base}:${path}`).replace(new RegExp(pattern(RegExp.escape(from)), 'gm'), (match) => {
      count++
      return match.replace(from, to)
    })
    return count === expected && bumped === git('show', `${head}:${path}`)
  })
}

console.log(releaseOnly(...process.argv.slice(2)))
