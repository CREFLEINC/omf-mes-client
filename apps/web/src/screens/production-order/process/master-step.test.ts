import { describe, expect, it } from 'vitest';
import { savedOrDefaultId } from './master-step';

describe('savedOrDefaultId', () => {
  it('저장한 개정을 아직 쓸 수 있으면 그대로 둔다', () => {
    expect(savedOrDefaultId(21, [21, 22], 22)).toBe(21);
  });

  it('저장한 개정을 더 이상 쓸 수 없으면 기본 개정으로 바꾼다', () => {
    expect(savedOrDefaultId(21, [22, 23], 22)).toBe(22);
    expect(savedOrDefaultId(21, [22, 23], null)).toBeNull();
  });

  it('개정 목록을 받기 전에는 저장한 개정을 바꾸지 않는다', () => {
    expect(savedOrDefaultId(21, undefined, null)).toBe(21);
  });

  it('저장한 개정이 없으면 기본 개정을 쓴다', () => {
    expect(savedOrDefaultId(undefined, [21, 22], 22)).toBe(22);
  });
});
