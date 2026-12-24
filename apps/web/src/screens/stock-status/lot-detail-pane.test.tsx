import { messages } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { balance, heldLotDetail } from './fixtures';
import { LotDetailPane, type LotDetailPaneProps } from './lot-detail-pane';
import type { ReferenceSource } from './lookups';

const t = messages.stockStatus;

const TODAY = new Date(2026, 7, 8);

const source = (values: [number, string][], overrides: Partial<ReferenceSource> = {}) =>
  ({
    entries: values.map(([id, label]) => ({ value: String(id), label, isActive: true })),
    isError: false,
    isLoading: false,
    ...overrides,
  }) satisfies ReferenceSource;

const UOMS = source([[9501, 'SAMPLE-EA']]);
const PARTNERS = source([[9601, 'SAMPLE-PTR-01 · 합성 거래처 가']]);

const ROW = balance({ groupBy: 'LOT', lotId: 9401 });

const renderPane = (overrides: Partial<LotDetailPaneProps> = {}) => {
  const onRetryReferences = vi.fn<() => void>();

  render(
    <LotDetailPane
      row={ROW}
      detail={heldLotDetail(TODAY)}
      today={TODAY}
      uomLookup={UOMS}
      partnerLookup={PARTNERS}
      onRetryReferences={onRetryReferences}
      {...overrides}
    />,
  );

  return { onRetryReferences, user: userEvent.setup() };
};

describe('LotDetailPane — 보류', () => {
  it('화면 코드나 이슈 번호가 보이지 않는다', () => {
    renderPane();

    expect(document.body.textContent ?? '').not.toMatch(/[MW]-0\d-\d\d|#\d{3}/);
  });
});

describe('LotDetailPane — 참조 실패', () => {
  it('실패하면 사유와 다시 시도가 이 구획에 나온다', async () => {
    const { onRetryReferences, user } = renderPane({
      uomLookup: source([], { isError: true }),
    });

    expect(screen.getByText(t.detail.referencesFailed)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    expect(onRetryReferences).toHaveBeenCalledTimes(1);
  });
});
