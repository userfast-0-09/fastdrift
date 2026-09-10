import { readdir, readFile, access } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
const root = fileURLToPath(new URL('..', import.meta.url));
const js = (await readdir(path.join(root,'js'))).filter(f => f.endsWith('.js')).map(f => 'js/' + f);
for (const file of ['index.html','style.css','hunters.css','favicon.svg',...js]) {
  const source = await readFile(path.join(root,file),'utf8');
  assert.equal(await readFile(path.join(root,'drift',file),'utf8'), source, `Mirror differs: ${file}. Run npm run sync.`);
  if (file.endsWith('.js')) {
    const check = spawnSync(process.execPath,['--check',path.join(root,file)],{encoding:'utf8'});
    assert.equal(check.status,0,check.stderr);
    for (const match of source.matchAll(/(?:from\s*|import\s*)['"](\.\.?\/[^'"]+)['"]/g)) {
      await access(path.resolve(root,path.dirname(file),match[1]));
    }
  }
}
const html = await readFile(path.join(root,'index.html'),'utf8');
const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
assert.equal(new Set(ids).size,ids.length,'Duplicate HTML ids');
for (const match of html.matchAll(/(?:src|href)="(\.\/[^"#]+)"/g)) await access(path.join(root,match[1]));
const code = (await Promise.all(js.map(f=>readFile(path.join(root,f),'utf8')))).join('\n');
const generated = [...code.matchAll(/\bid="([\w-]+)"/g)].map(m=>m[1]);
for (const match of code.matchAll(/(?:getElementById|this\.el)\('([\w-]+)'\)/g)) {
  assert.ok(ids.includes(match[1]) || generated.includes(match[1]),`Missing UI target: ${match[1]}`);
}
console.log(`Checked ${js.length} modules, public paths, UI targets and both entrypoints.`);
