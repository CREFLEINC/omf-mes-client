import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ApiRequestError } from '../../patterns/request';
import { DetailSlot, type DetailSlotProps } from './detail-slot';
import type { DispositionLookup } from './lookups';

vi.mock('../../patterns/item-text');

const lookup = (): DispositionLookup => ({
  entries: [
    { value: '5001', label: 'SYNTH-ITEM-1 · 합성 품목', isActive: true },
    { value: '7001', label: 'EA', isActive: true },
  ],
  truncated: false,
  isError: false,
  isLoading: false,
});

const baseProps = (): DetailSlotProps => ({
  severity: { entries: [], truncated: false, isError: false, isLoading: false },
  selectedId: 41,
  detail: {
    isPending: false,
    isError: false,
    isNotFound: false,
    error: null,
    view: {
      nonconformanceNo: 'NC-TEST-0041',
      itemId: 5001,
      severityCode: 'CODE-B',
      statusCode: 'CODE-C',
      openedAtText: '2026-08-12 09:30',
      description: '도장 표면 박리',
      affectedQtyText: '320',
      origin: 'other',
      lots: [
        {
          nonconformanceLotId: 9001,
          lotId: 8001,
          lotNoText: 'LOT-TEST-0088',
          affectedQtyText: '320',
          uomId: 7001,
          qualityStatusText: 'CODE-D → CODE-E',
          qualityStatusCode: 'DEFECTIVE',
        },
      ],
    },
  },
  items: lookup(),
  uoms: lookup(),
  onRetry: vi.fn(),
});

const renderSlot = (overrides: Partial<DetailSlotProps> = {}) => {
  const props = { ...baseProps(), ...overrides };
  return { ...render(<DetailSlot {...props} />), props, user: userEvent.setup() };
};

const retry = (): HTMLElement | null =>
  screen.queryByRole('button', { name: messages.common.retry });

describe('DetailSlot 상태 갈래', () => {
  it('그 밖의 실패에는 다시 시도를 낸다 — 눌러서 풀린다', async () => {
    const { props, user } = renderSlot({
      detail: {
        ...baseProps().detail,
        isError: true,
        error: new ApiRequestError({ kind: 'http', status: 500 }),
      },
    });

    const button = retry();
    expect(button).not.toBeNull();
    await user.click(button as HTMLElement);

    expect(props.onRetry).toHaveBeenCalledOnce();
  });
});
