/**
 * Pourcentages entiers dont la somme fait 100 (plus fort reste) : « 84 + 4 + 12 », jamais « 84 + 4 + 11 ».
 * Tout est à zéro si le total est nul.
 */
export function wholePercents(values: readonly number[]): readonly number[] {
  const total = values.reduce((a, b) => a + b, 0);
  if (total === 0) {
    return values.map(() => 0);
  }
  const exact = values.map((v) => (v * 100) / total);
  const result = exact.map(Math.floor);
  let missing = 100 - result.reduce((a, b) => a + b, 0);
  const order = exact
    .map((value, index) => ({ index, rest: value - Math.floor(value) }))
    .sort((a, b) => b.rest - a.rest || a.index - b.index);
  for (const { index } of order) {
    if (missing <= 0) {
      break;
    }
    result[index] = (result[index] ?? 0) + 1;
    missing -= 1;
  }
  return result;
}
