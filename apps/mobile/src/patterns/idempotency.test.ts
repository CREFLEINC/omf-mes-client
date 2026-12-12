import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useIdempotencyKey } from './idempotency';

const mount = (target?: string | number | null) =>
  renderHook(({ value }: { value?: string | number | null }) => useIdempotencyKey(value), {
    initialProps: { value: target },
  });

describe('한 번의 확정에 붙는 멱등키', () => {
  it('같은 대상이면 같은 키를 준다', () => {
    const { result } = mount('7:120');

    expect(result.current.current()).toBe(result.current.current());
  });

  it('대상이 바뀌면 새 키로 간다', () => {
    const { result, rerender } = mount('7:120');
    const first = result.current.current();

    rerender({ value: '8:120' });

    expect(result.current.current()).not.toBe(first);
  });

  it('대상이 잠깐 달라졌다 돌아오면 같은 키를 준다', () => {
    const { result, rerender } = mount('7:120');
    const first = result.current.current();

    rerender({ value: '8:120' });
    rerender({ value: '7:120' });

    expect(result.current.current()).toBe(first);
  });

  it('비우면 다음 시도는 새 키로 간다', () => {
    const { result } = mount('7:120');
    const first = result.current.current();

    result.current.reset();

    expect(result.current.current()).not.toBe(first);
  });

  it('대상을 넘기지 않으면 비우기로만 갈린다', () => {
    const { result, rerender } = mount();
    const first = result.current.current();

    rerender({ value: undefined });
    expect(result.current.current()).toBe(first);

    result.current.reset();
    expect(result.current.current()).not.toBe(first);
  });

  it('null 과 넘기지 않은 것을 같은 대상으로 보지 않는다', () => {
    const { result, rerender } = mount(null);
    const first = result.current.current();

    rerender({ value: undefined });

    expect(result.current.current()).not.toBe(first);
  });
});
