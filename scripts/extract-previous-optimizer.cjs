const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const parser = require('@babel/parser');
const traverse = require('@babel/traverse').default;
const generate = require('@babel/generator').default;
const sourcePath = 'desktop-bin/dist/assets/index-1BwddoPy.js';
const source = fs.readFileSync(sourcePath, 'utf8');
const ast = parser.parse(source, { sourceType: 'module' });
let root;
traverse(ast, { FunctionDeclaration(p) {
  const code = source.slice(p.node.start, p.node.end);
  if (code.includes('totalPhysicalSheets:') && code.includes('seedUsed:') && code.includes('engineUsed:')) root = p;
} });
if (!root) throw new Error('Previous optimiser entry point not found');
const found = new Map();
function collect(p) {
  if (found.has(p.node.start)) return;
  found.set(p.node.start, p);
  p.traverse({ ReferencedIdentifier(ref) {
    const binding = ref.scope.getBinding(ref.node.name);
    if (binding && binding.scope.path.isProgram()) collect(binding.path);
  } });
}
collect(root);
const declarations = [...found.values()].sort((a,b) => a.node.start-b.node.start).map(p =>
  p.isVariableDeclarator() ? `const ${generate(p.node).code};` : generate(p.node).code);
const destination = 'artifacts/layout-audit';
fs.mkdirSync(destination, { recursive: true });
fs.writeFileSync(path.join(destination, 'previous-optimizer.mjs'), declarations.join('\n') + `\nexport { ${root.node.id.name} as runOptimization };\n`);
fs.writeFileSync(path.join(destination, 'previous-provenance.json'), JSON.stringify({
  sourcePath, sha256: crypto.createHash('sha256').update(source).digest('hex'),
  entryPoint: root.node.id.name, declarations: declarations.length,
}, null, 2));
console.log({ entryPoint: root.node.id.name, declarations: declarations.length });
