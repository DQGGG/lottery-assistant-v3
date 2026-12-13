import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const out = path.join(root, 'www');

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

for (const name of ['index.html', 'dlt.html']) {
  fs.copyFileSync(path.join(root, name), path.join(out, name));
}

for (const name of ['assets', 'data']) {
  fs.cpSync(path.join(root, name), path.join(out, name), { recursive: true });
}

console.log('Prepared local web bundle in www/ for Capacitor.');
