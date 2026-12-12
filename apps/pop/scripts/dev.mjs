import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');

await import('./build.mjs');

const { default: electronPath } = await import('electron');

const electron = spawn(electronPath, ['.'], { cwd: root, stdio: 'inherit', env: process.env });
electron.on('exit', (code) => process.exit(code ?? 0));
