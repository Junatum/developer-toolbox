// SPDX-License-Identifier: GPL-3.0-or-later
import {tools} from './tools.js';
import {structuredTools} from './ux.js';
import {regexMatches} from './core.js';
import {checkInputs,boundedJson,MAX_OUTPUT} from './limits.js';
export const mainThreadTool = id => id === 'xml-format' || id === 'xml-validate';
export const executionTimeout = id => id === 'regex' ? 1000 : 5000;
export async function runTool(id, values) {
  const tool = tools.find(t => t.id === id);
  if (!tool) throw Error('Unknown tool');
  checkInputs(values);
  const value = id === 'regex' ? regexMatches(values.input, values.pattern, values.flags) : await tool.run(values);
  const text = typeof value === 'string' ? value : boundedJson(value);
  if (text.length > MAX_OUTPUT) throw Error('Output size limit exceeded');
  // Structured views keep their data alongside the original copy/download output.
  return {text, data: tool.kind === 'tree' || structuredTools.has(id) ? value : true};
}
