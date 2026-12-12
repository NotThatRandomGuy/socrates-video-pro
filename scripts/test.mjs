import { spawnSync } from 'node:child_process';
for (const test of ['scripts/prepare-converters.mjs', 'scripts/check.mjs', 'tests/converters.mjs', 'tests/converter-native.mjs', 'tests/converter-ui.mjs', 'tests/storage.mjs', 'tests/smoke.mjs', 'tests/interact.mjs', 'tests/canvas.mjs', 'tests/audit.mjs', 'tests/version120.mjs', 'tests/version125.mjs', 'tests/compatibility.mjs', 'tests/updates.mjs', 'tests/update-transfer.mjs', 'tests/updater-ui.mjs', 'tests/shortform.mjs', 'tests/image-studio.mjs', 'tests/fileproto.mjs']) {
  const result = spawnSync(process.execPath, [test], { stdio: 'inherit', timeout: 360000 });
  if (result.status !== 0) { console.error(result.error || `${test} failed`); process.exit(1); }
}
