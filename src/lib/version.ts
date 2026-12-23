/** Whether release `a` is newer than `b`; compares numbers, so 1.10.0 is newer than 1.9.0. */
export function isNewer(a: string, b: string) {
  const [left, right] = [a, b].map((version) => version.split('.').map(Number))
  const at = left.findIndex((part, index) => part !== right[index])
  return at >= 0 && left[at] > right[at]
}
