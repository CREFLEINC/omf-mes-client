import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, '..');

const cssFiles = (): string[] => {
  const found: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const path = join(dir, entry);
      if (statSync(path).isDirectory()) {
        walk(path);
      } else if (path.endsWith('.css')) {
        found.push(path);
      }
    }
  };
  walk(SRC);
  return found;
};

const ALLOWED = [
  'app/../screens/device-registration/screen.css :: .device-registration__info h2',
];

describe('구획 제목', () => {
  it('규칙을 한 자리에만 둔다', () => {
    const offenders: string[] = [];

    for (const path of cssFiles()) {
      const name = path.slice(SRC.length + 1);
      for (const match of readFileSync(path, 'utf-8').matchAll(
        /^([^{}\n]*\bh[1-6]\b[^{}\n]*)\{/gm,
      )) {
        const selector = match[1]!.trim();
        if (selector === 'section > h2') continue;
        if (ALLOWED.some((each) => each.endsWith(`:: ${selector}`))) continue;
        offenders.push(`${name} :: ${selector}`);
      }
    }

    expect(offenders).toEqual([]);
  });
});
