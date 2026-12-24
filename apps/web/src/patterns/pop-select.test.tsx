import { act, fireEvent, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { renderWithProviders } from '../test/api-harness';
import { PopSelect } from './pop-select';

describe('PopSelect — 스캔 목록', () => {
  const SHORT = [
    { value: '1', label: 'SH-0001' },
    { value: '2', label: 'SH-0002' },
  ];

  it('찍고 나서 부모가 다시 그려져도 «멎은 때»를 기준으로 고른다', async () => {
    vi.useFakeTimers();
    const onChange = vi.fn();

    const Host = () => {
      const [tick, setTick] = useState(0);

      return (
        <>
          <button
            type="button"
            onClick={() => {
              setTick((n) => n + 1);
            }}
          >
            다시 그리기 {tick}
          </button>
          <PopSelect
            aria-label="출하대상"
            options={SHORT.map((option) => ({ ...option }))}
            scannable
            onChange={onChange}
          />
        </>
      );
    };

    try {
      renderWithProviders(<Host />);
      fireEvent.click(screen.getByRole('combobox', { name: '출하대상' }));
      fireEvent.change(screen.getByRole('searchbox', { name: '스캔 또는 목록 검색' }), {
        target: { value: 'SH-0002' },
      });

      act(() => {
        vi.advanceTimersByTime(100);
      });
      expect(onChange).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole('button', { name: /다시 그리기/u }));
      act(() => {
        vi.advanceTimersByTime(100);
      });

      expect(onChange).toHaveBeenCalledWith('2');
    } finally {
      vi.useRealTimers();
    }
  });
});
