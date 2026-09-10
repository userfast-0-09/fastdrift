import { readdir, mkdir, copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = fileURLToPath(new URL('..', import.meta.url));
await mkdir(path.join(root, 'drift/js'), { recursive: true });
const files = ['index.html', 'style.css', 'hunters.css', 'favicon.svg', ...(await readdir(path.join(root,'js'))).filter(f => f.endsWith('.js')).map(f => 'js/' + f)];
for (const file of files) await copyFile(path.join(root, file), path.join(root, 'drift', file));
console.log(`Synced ${files.length} public files to /drift/.`);
