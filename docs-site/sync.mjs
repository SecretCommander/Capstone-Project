// Menyalin dokumen sumber (../docs/*.md) ke content/ saat build di Vercel.
// Bila ../docs tidak terjangkau, salinan yang sudah di-commit tetap dipakai.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.join(here, '..', 'docs');
const dst = path.join(here, 'content');
const files = ['API.md', 'FRONTEND_INTEGRATION.md', 'ADAPTASI_BATCH_FORM.md', 'DEPLOY_RAILWAY.md'];

fs.mkdirSync(dst, { recursive: true });
let copied = 0;
for (const f of files) {
  const from = path.join(src, f);
  if (fs.existsSync(from)) {
    fs.copyFileSync(from, path.join(dst, f));
    copied += 1;
  }
}
console.log(copied ? `docs-site: ${copied} dokumen disalin dari docs/` : 'docs-site: docs/ tidak terjangkau, memakai salinan yang ada di content/');
