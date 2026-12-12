import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, '..');

const filesUnder = (root: string, test: (path: string) => boolean): string[] => {
  const found: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const path = join(dir, entry);
      if (statSync(path).isDirectory()) {
        walk(path);
      } else if (test(path)) {
        found.push(path);
      }
    }
  };
  walk(root);
  return found;
};

const rulesIn = (css: string): { selector: string; declarations: string[] }[] =>
  [...css.replaceAll(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({
    selector: match[1]!.trim().replaceAll(/\s+/g, ' '),
    declarations: match[2]!
      .split(';')
      .map((declaration) => declaration.trim())
      .filter((declaration) => declaration !== ''),
  }));

const BRAND = /var\(--(primary|primary-container|on-primary-container|primary-text)\)/;

const ALLOWED = [
  'app/shell-home.css :: .shell-home__resume-icon',
  'app/shell-home.css :: .shell-home__resume-card .shell-home__text small',
  'screens/product-picking/screen.css :: .picking-lot__replace.pda-button--outlined.pda-button--outlined:not(:disabled)',
  'screens/inbound-receipt/screen.css :: .receive-tally__close.pda-button--outlined.pda-button--outlined:not(:disabled), .item-lots__close.pda-button--outlined.pda-button--outlined:not(:disabled)',
  'screens/inbound-close/screen.css :: .inbound-close__close-all.pda-button--outlined.pda-button--outlined:not(:disabled)',
];

describe('빨강 한정', () => {
  it('브랜드 빨강은 정해 둔 자리와 초점 테두리에만 쓴다', () => {
    const offenders: string[] = [];

    for (const css of filesUnder(SRC, (path) => path.endsWith('.css'))) {
      const name = css.slice(SRC.length + 1);

      for (const { selector, declarations } of rulesIn(readFileSync(css, 'utf-8'))) {
        if (selector.startsWith('@')) {
          continue;
        }

        if (selector.split(',').every((part) => part.includes(':focus'))) {
          continue;
        }

        if (ALLOWED.includes(`${name} :: ${selector}`)) {
          continue;
        }

        for (const declaration of declarations) {
          if (BRAND.test(declaration) && !declaration.startsWith('--')) {
            offenders.push(`${name} :: ${selector} :: ${declaration}`);
          }
        }
      }
    }

    expect(offenders).toEqual([]);
  });

  it('디자인 시스템의 글자 빨강을 차콜로 돌린다', () => {
    const rules = rulesIn(readFileSync(join(HERE, 'app.css'), 'utf-8'));

    expect(
      rules.some(
        (rule) =>
          rule.selector === 'body' &&
          rule.declarations.includes('--primary-text: var(--on-surface)'),
      ),
    ).toBe(true);
  });
});

const WRAPPED: { name: string; wrapper: string }[] = [
  { name: 'Button', wrapper: join(SRC, 'patterns', 'button.tsx') },
  { name: 'Card', wrapper: join(SRC, 'patterns', 'card.tsx') },
];

describe('부품 겉', () => {
  for (const { name, wrapper } of WRAPPED) {
    it(`디자인 시스템 ${name} 을 바로 가져다 쓰지 않는다`, () => {
      const offenders = filesUnder(
        SRC,
        (path) => /\.tsx?$/.test(path) && !path.includes('.test.') && path !== wrapper,
      )
        .filter((path) =>
          [
            ...readFileSync(path, 'utf-8').matchAll(/import \{([^}]*)\} from '@crefle\/web-ui'/g),
          ].some((match) =>
            match[1]!
              .split(',')
              .map((each) => each.trim())
              .includes(name),
          ),
        )
        .map((path) => path.slice(SRC.length + 1));

      expect(offenders).toEqual([]);
    });
  }
});
