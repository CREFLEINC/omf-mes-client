import { describe, expect, it } from 'vitest';

import { bomComponentDetailPath, bomKeys } from './bom-queries';

const isPrefixOf = (prefix: readonly unknown[], key: readonly unknown[]): boolean =>
  prefix.every((part, index) => key[index] === part);

describe('bomKeys', () => {
  it('구성품 목록 키가 행 상세 키를 덮는다', () => {
    expect(isPrefixOf(bomKeys.components(2001), bomKeys.component(2001, 7001))).toBe(true);
  });

  it('구성품 목록 키가 다른 자재 명세서를 덮지 않는다', () => {
    expect(isPrefixOf(bomKeys.components(2001), bomKeys.component(2002, 7001))).toBe(false);
  });
});

describe('bomComponentDetailPath', () => {
  it('행 상세 요청 경로와 같은 문자열을 만든다', () => {
    expect(bomComponentDetailPath(2001, 7001)).toBe('/planning/boms/2001/components/7001');
  });
});
