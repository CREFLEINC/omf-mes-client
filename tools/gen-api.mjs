import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { writeMergedSpec } from './merge-spec.mjs';
import { resolveSpecPaths } from './mock/resolve-spec.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const specPaths = resolveSpecPaths();
const outPath = path.join(repoRoot, 'packages/api-client/src/generated/api.d.ts');
const openapiTypescriptCli = path.join(repoRoot, 'node_modules/openapi-typescript/bin/cli.js');

console.log(`타입 생성: 계약 ${specPaths.length}벌`);
for (const specPath of specPaths) console.log(`  ${specPath}`);

const mergedSpecPath = writeMergedSpec(specPaths);
console.log(`  병합본 → ${mergedSpecPath}`);
console.log(`  → ${outPath}`);

execFileSync(
  process.execPath,
  [openapiTypescriptCli, mergedSpecPath, '--default-non-nullable', 'false', '-o', outPath],
  {
    cwd: repoRoot,
    stdio: 'inherit',
  },
);
