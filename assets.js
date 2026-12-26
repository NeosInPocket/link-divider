import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

// Update module imports before computing the entry point's version.
const dependencies = {
  'app.js': ['generator.js', 'sync.js'],
  'index.html': ['app.js', 'style.css']
};

export async function updateAssets(checkOnly = false) {
  for (const [file, assets] of Object.entries(dependencies)) {
    const path = new URL(file, import.meta.url);
    const original = await readFile(path, 'utf8');
    let updated = original;
    for (const asset of assets) {
      const source = await readFile(new URL(asset, import.meta.url), 'utf8');
      const version = createHash('sha256').update(source.replaceAll('\r\n', '\n')).digest('hex').slice(0, 12);
      const reference = new RegExp(asset.replace('.', '\\.') + '(?:\\?v=[a-f0-9]+)?(?=["\'])', 'g');
      if (!updated.match(reference)) throw new Error(`Нет ссылки на ${asset} в ${file}`);
      updated = updated.replace(reference, `${asset}?v=${version}`);
    }
    if (updated === original) continue;
    if (checkOnly) throw new Error(`Обновите версии файлов в ${file} командой node assets.js`);
    await writeFile(path, updated);
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await updateAssets();
