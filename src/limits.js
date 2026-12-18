// SPDX-License-Identifier: GPL-3.0-or-later
export const MAX_INPUT_BYTES = 1_048_576;
export const MAX_OUTPUT = 8_388_608;
export const MAX_DEPTH = 256;
export function checkInputs(values) {
  for (const v of Object.values(values)) {
    if (typeof v === 'string' && (v.length > MAX_INPUT_BYTES || new TextEncoder().encode(v).length > MAX_INPUT_BYTES)) throw Error('Input limit: 1 MiB per field');
  }
}
// Scan JSON syntax outside quoted strings before recursive serialization or structured cloning.
export function checkJsonDepth(text) {
  let quoted = false, escaped = false, depth = 0;
  for (const c of text) {
    if (quoted) {
      if (escaped) escaped = false;
      else if (c === '\\') escaped = true;
      else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === '[' || c === '{') {
      if (++depth > MAX_DEPTH) throw Error('JSON nesting limit: 256');
    } else if (c === ']' || c === '}') depth--;
  }
}
export function outputBudget(max = MAX_OUTPUT) {
  let used = 0;
  return text => {
    used += text.length;
    if (used > max) throw Error('Output size limit exceeded');
    return text;
  };
}
// Bound pretty-printed JSON before allocating the full expanded string.
export function boundedJson(value) {
  const count = outputBudget();
  function visit(v, depth) {
    if (depth > MAX_DEPTH + 4) throw Error('JSON output nesting limit');
    if (v === undefined) return;
    if (v === null || typeof v !== 'object') { count(JSON.stringify(v)); return; }
    const array = Array.isArray(v), entries = Object.entries(v).filter(([,x]) => array || x !== undefined);
    count('  ');
    for (let i = 0; i < entries.length; i++) {
      const [k, x] = entries[i];
      count(' '.repeat(2 * (depth + 1)) + '\n' + (i ? ',' : ''));
      if (!array) count(JSON.stringify(k) + ': ');
      visit(x, depth + 1);
    }
    if (entries.length) count('\n' + ' '.repeat(depth * 2));
  }
  visit(value, 0);
  const result = JSON.stringify(value, null, 2);
  if (typeof result !== 'string' || result.length > MAX_OUTPUT) throw Error('Output size limit exceeded');
  return result;
}
