import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const SECONDARY_SELECTORS = ['.pop-logout'];
const LOOK_PROPERTIES = /(?:^|;|\s)(background(?:-color)?|color|border(?:-color)?|box-shadow)\s*:/u;

const rulesOf = (file: string): { selector: string; body: string }[] =>
  readFileSync(resolve(process.cwd(), file), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//gu, '')
    .split('}')
    .map((chunk) => {
      const [selector = '', body = ''] = chunk.split('{');
      return { selector: selector.trim(), body };
    })
    .filter(({ body }) => body.trim() !== '');

describe('POP 머리줄 보조 동작은 테두리 버튼으로 그려진다', () => {
  it.each(['src/app/pop.css', 'src/app/app.css'])(
    '%s 가 보조 동작 버튼의 바탕, 글자색, 테두리를 덮어쓰지 않는다',
    (file) => {
      const overrides = rulesOf(file).filter(
        ({ selector, body }) =>
          SECONDARY_SELECTORS.some((target) => selector.includes(target)) &&
          /button/u.test(selector) &&
          LOOK_PROPERTIES.test(body),
      );

      expect(overrides.map(({ selector }) => selector)).toEqual([]);
    },
  );
});
