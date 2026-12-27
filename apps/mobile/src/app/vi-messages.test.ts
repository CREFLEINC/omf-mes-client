import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { Messages } from '@omf-mes/i18n';
import { ko, vi } from '@omf-mes/i18n/locales';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, '..');

const HANGUL = /[가-힣]/;
const BILINGUAL = /^(codeValueNames\.SL_TYPE\.|popUniform\.textKeyboard\.lang$)/;

const usedSlices = (): string[] => {
  const names = new Set<string>();

  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir)) {
      const path = join(dir, entry);

      if (statSync(path).isDirectory()) {
        walk(path);
        continue;
      }

      if (!/\.tsx?$/.test(entry) || entry.includes('.test.')) {
        continue;
      }

      for (const match of readFileSync(path, 'utf8').matchAll(/messages\.([a-zA-Z]+)/g)) {
        names.add(match[1]!);
      }
    }
  };

  walk(SRC);
  return [...names].filter((name) => name in ko);
};

const leaves = (value: unknown, path: string, found: [string, string][]): void => {
  if (typeof value === 'string') {
    found.push([path, value]);
    return;
  }

  if (typeof value === 'function') {
    const probe = (value as (...args: unknown[]) => unknown).length;
    const args = Array.from({ length: probe }, () => '0');

    try {
      const made = (value as (...args: unknown[]) => unknown)(...args);

      if (typeof made === 'string') {
        found.push([`${path}()`, made]);
      }
    } catch {}

    return;
  }

  if (value !== null && typeof value === 'object') {
    for (const [key, inner] of Object.entries(value)) {
      leaves(inner, path === '' ? key : `${path}.${key}`, found);
    }
  }
};

describe('베트남어 문구', () => {
  const slices = usedSlices();

  it('모바일이 쓰는 슬라이스를 하나도 빠뜨리지 않는다', () => {
    const untouched = slices.filter(
      (name) => vi[name as keyof Messages] === ko[name as keyof Messages],
    );

    expect(untouched).toEqual([]);
  });

  it('화면에 나가는 값에 한국어가 남지 않는다', () => {
    const offenders: string[] = [];

    for (const name of slices) {
      const found: [string, string][] = [];
      leaves(vi[name as keyof Messages], name, found);

      for (const [path, text] of found) {
        if (HANGUL.test(text)) {
          offenders.push(`${path} — ${text}`);
        }
      }
    }

    expect(offenders).toEqual([]);
  });

  it('모바일이 쓰지 않는 슬라이스도 옮겼으면 한국어가 남지 않는다', () => {
    const mobile = new Set(slices);
    const offenders: string[] = [];

    for (const name of Object.keys(ko) as (keyof Messages)[]) {
      if (mobile.has(name) || vi[name] === ko[name]) continue;

      const found: [string, string][] = [];
      leaves(vi[name], name, found);

      for (const [path, text] of found) {
        if (HANGUL.test(text) && !BILINGUAL.test(path)) offenders.push(`${path} — ${text}`);
      }
    }

    expect(offenders).toEqual([]);
  });
});
