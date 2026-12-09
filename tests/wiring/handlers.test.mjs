// Every function an inline handler calls must be reachable from global scope.
//
// A function declared inside another function parses cleanly, throws nothing
// at load, and shows no error anywhere — it is simply invisible when the user
// clicks the button. That is how Save PDF stayed broken: a missing brace left
// exportEvalPDF nested inside buildInvoiceAnnexHTML, and a stray brace further
// down balanced the file so every syntax check passed.
//
// This parses the real script blocks, collects what actually reaches global
// scope, and checks it against every name called from an inline handler.
//
//   npm run test:wiring

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as acorn from 'acorn';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FILE = path.resolve(HERE, '..', '..', 'index.html');
const G = '\x1b[32m', R = '\x1b[31m', D = '\x1b[2m', X = '\x1b[0m';
let failures = 0;
const check = (name, cond, detail) => cond
  ? console.log(`${G}PASS${X}  ${name}`)
  : (console.log(`${R}FAIL${X}  ${name}\n      ${D}${detail}${X}`), failures++);

const html = readFileSync(FILE, 'utf8');

// Names that look like handler calls but are not, each with the reason it is
// exempt. A name that stops appearing is reported too, so this list cannot rot.
const EXPECT = {
  var:   'CSS var(--token) inside an inline style change',
  rgba:  'CSS rgba() colour inside an inline style change',
  q:     'render-time escaper in renderTWPanel; the published attribute holds its result, not a call',
  sendEvalEmail: 'defined inside the evaluation report document that saveEvalAsDocument generates, not in this page',
};

const globals = new Set(), nested = new Map();
let parsed = 0, parseFail = [];
const re = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g;
let m, bi = 0;
while ((m = re.exec(html))) {
  bi++;
  const code = m[1];
  const base = html.slice(0, m.index + m[0].indexOf(code)).split('\n').length - 1;
  let ast;
  try { ast = acorn.parse(code, { ecmaVersion: 'latest' }); parsed++; }
  catch (e) { parseFail.push(`block ${bi}: ${e.message}`); continue; }
  for (const node of ast.body) {
    if (node.type === 'FunctionDeclaration' && node.id) globals.add(node.id.name);
    if (node.type === 'VariableDeclaration')
      node.declarations.forEach(d => { if (d.id.type === 'Identifier') globals.add(d.id.name); });
    if (node.type === 'ClassDeclaration' && node.id) globals.add(node.id.name);
  }
  (function walk(node, owner) {
    if (!node || typeof node.type !== 'string') return;
    const isFn = node.type === 'FunctionDeclaration' && node.id;
    if (isFn && owner) nested.set(node.id.name, { owner, line: code.slice(0, node.start).split('\n').length + base });
    const next = isFn ? node.id.name : (node.type.includes('Function') ? (owner || '(anonymous)') : owner);
    for (const k in node) {
      if (k === 'type' || k === 'start' || k === 'end') continue;
      const v = node[k];
      if (Array.isArray(v)) v.forEach(c => walk(c, next));
      else if (v && typeof v.type === 'string') walk(v, next);
    }
  })(ast, null);
}
check('every inline script block parses', parseFail.length === 0, parseFail.join(' | '));
check('script blocks were found and parsed', parsed >= 4, `only ${parsed} parsed`);

const BUILTIN = new Set(['alert','confirm','prompt','parseInt','parseFloat','String','Number','Boolean',
  'Array','Object','JSON','Math','Date','RegExp','encodeURIComponent','decodeURIComponent','setTimeout',
  'setInterval','clearTimeout','isNaN','isFinite','eval','fetch','Promise','Error','Set','Map','open','print',
  'if','for','while','switch','catch','return','typeof','function','new','else','do','try','void','delete','in','of']);

const calls = new Map();
const attrRe = /\son(?:click|change|input|blur|focus|keydown|keyup|submit|mouseover|mouseout|dblclick)\s*=\s*(["'])([\s\S]*?)\1/g;
let a;
while ((a = attrRe.exec(html))) {
  const line = html.slice(0, a.index).split('\n').length;
  for (const c of a[2].matchAll(/(^|[^.\w$])([A-Za-z_$][\w$]*)\s*\(/g)) {
    const nm = c[2];
    if (!BUILTIN.has(nm) && !calls.has(nm)) calls.set(nm, line);
  }
}
check('inline handlers were found to check', calls.size > 50, `only ${calls.size} found`);

const unreachable = [...calls.entries()].filter(([nm]) => !globals.has(nm) && !(nm in EXPECT));
check('every function an inline handler calls is reachable from global scope',
  unreachable.length === 0,
  unreachable.map(([nm, line]) => {
    const n = nested.get(nm);
    return `${nm} (used line ${line}) ${n ? `is NESTED INSIDE ${n.owner}, declared line ${n.line}` : 'is not declared anywhere'}`;
  }).join('; '));

// Specifically the button that was broken, so the regression is named.
check('Save PDF is callable', globals.has('exportEvalPDF') && !nested.has('exportEvalPDF'),
  nested.has('exportEvalPDF') ? `nested inside ${nested.get('exportEvalPDF').owner}` : 'not declared');

// Keep the exemption list honest: an entry nobody needs any more is removed.
const stale = Object.keys(EXPECT).filter(nm => !calls.has(nm) || globals.has(nm));
check('the exemption list holds nothing stale', stale.length === 0,
  'no longer needed, delete from EXPECT: ' + stale.join(', '));

console.log(`\n${D}${globals.size} globals · ${calls.size} handler targets · ${nested.size} nested functions${X}`);
console.log(failures === 0 ? `\n${G}every button is wired to something that exists${X}` : `\n${R}${failures} check(s) failed${X}`);
process.exit(failures ? 1 : 0);
