// node tools/release.mjs — شغّله بعد أي تعديل وقبل الرفع، ليصل التحديث إلى الأجهزة المثبّت عليها التطبيق
import fs from 'node:fs'; import path from 'node:path'; import { createHash } from 'node:crypto';
const root = path.resolve(import.meta.dirname, '..'), f = path.join(root, 'sw.js');
const sw = fs.readFileSync(f, 'utf8').replace(/const VERSION = '.*?'/, "const VERSION = 'dev'");
const files = [...sw.match(/const FILES = \[([\s\S]*?)\]/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]).filter(x => x !== './');
const h = createHash('sha256').update(sw);
for (const x of files) h.update(x).update(fs.readFileSync(path.join(root, x)));
const v = h.digest('hex').slice(0, 10);
fs.writeFileSync(f, sw.replace("const VERSION = 'dev'", `const VERSION = '${v}'`));
console.log(v, files.length);
