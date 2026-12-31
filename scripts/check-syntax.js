import { spawnSync } from 'node:child_process';

const listed = spawnSync('git', ['ls-files', '--', '*.js'], { encoding: 'utf8' });
if (listed.error || listed.status !== 0) {
  console.error(listed.error?.message || listed.stderr || 'Não foi possível listar os arquivos JavaScript rastreados.');
  process.exit(1);
}

const files = [...new Set([...listed.stdout.split(/\r?\n/).filter(Boolean), 'scripts/check-syntax.js'])];
const failures = [];
for (const file of files) {
  const checked = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (checked.status !== 0) failures.push({ file, detail: checked.stderr || checked.stdout });
}

if (failures.length) {
  for (const failure of failures) console.error(`${failure.file}\n${failure.detail}`);
  process.exitCode = 1;
} else {
  console.log(`Sintaxe JavaScript válida: ${files.length} arquivo(s).`);
}
