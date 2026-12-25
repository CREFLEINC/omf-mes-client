import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..');

const tsxUnder = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);

    if (entry.isDirectory()) {
      return tsxUnder(path);
    }

    return entry.name.endsWith('.tsx') && !entry.name.includes('.test.') ? [path] : [];
  });

const screenFiles = (): { name: string; text: string }[] =>
  ['screens', 'patterns'].flatMap((root) =>
    tsxUnder(join(SRC, root)).map((path) => ({
      name: path.slice(SRC.length + 1),
      text: readFileSync(path, 'utf-8'),
    })),
  );

const KNOWN_EXCEPTIONS = new Set([
  'patterns/scan-replace-dialog.tsx',
  'patterns/confirm-dialog.tsx',
  'screens/device-registration/unregister.tsx',
  'screens/inbound-receipt/close-all-dialogs.tsx',
  'screens/production-issue/item-table.tsx',
]);

describe('터치 규격', () => {
  it('핵심 액션 버튼은 2xl 이다', () => {
    const offenders = screenFiles()
      .filter((file) => !KNOWN_EXCEPTIONS.has(file.name))
      .filter((file) => file.text.includes('variant="filled"'))
      .filter((file) => !file.text.includes('size="2xl"'))
      .map((file) => file.name);

    expect(offenders).toEqual([]);
  });

  it('입력류에 2xl 을 주지 않는다', () => {
    const offenders = screenFiles()
      .filter((file) => /<(TextField|TextArea|Select|NumberPad)[^>]*size="2xl"/s.test(file.text))
      .map((file) => file.name);

    expect(offenders).toEqual([]);
  });
});
