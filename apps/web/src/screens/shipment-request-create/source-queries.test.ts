// @vitest-environment jsdom

import { describe, expect, it } from 'vitest';

import { renderHookWithProviders } from '../../test/api-harness';
import { useSalesOrderDetail } from './source-queries';

describe('useSalesOrderDetail', () => {
  it('고르기 전에는 부르지 않는다', () => {
    const { result } = renderHookWithProviders(() => useSalesOrderDetail(null));

    expect(result.current.isPending).toBe(true);
    expect(result.current.fetchStatus).toBe('idle');
  });
});
