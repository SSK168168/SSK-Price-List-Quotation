import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const outDir = path.join(root, 'dist-gas');
const gasDir = path.join(root, 'gas');

fs.mkdirSync(outDir, { recursive: true });
fs.copyFileSync(path.join(outDir, 'index.html'), path.join(gasDir, 'index.html'));
fs.copyFileSync(path.join(gasDir, 'Code.gs'), path.join(outDir, 'Code.gs'));
fs.copyFileSync(
  path.join(gasDir, 'appsscript.json'),
  path.join(outDir, 'appsscript.json')
);

console.log(
  'Prepared gas/index.html and dist-gas/ containing index.html, Code.gs, and appsscript.json'
);
