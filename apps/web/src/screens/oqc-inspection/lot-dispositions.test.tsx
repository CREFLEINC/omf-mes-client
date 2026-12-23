import { messages } from '@omf-mes/i18n';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { renderWithProviders } from '../../test/api-harness';
import { dispositionStub, requestedPaths } from '../disposition-decision/fixtures';
import { LotDispositions } from './lot-dispositions';

const boxName = messages.dispositionDecision.box.title;

const listQuery = (): URLSearchParams => {
  const path = requestedPaths().find((item) => item.startsWith('/quality/nonconformances?'));
  return new URLSearchParams(path?.split('?')[1] ?? '');
};

describe('LotDispositions — 생산 LOT 검사 건의 부적합 처분(omf-all-around#520)', () => {
  it('이 검사 건의 부적합만 불러 처분 상자를 세운다', async () => {
    renderWithProviders(<LotDispositions inspectionRequestId={23} />, { fetch: dispositionStub() });

    expect(await screen.findByRole('region', { name: boxName })).toBeInTheDocument();
    expect(listQuery().get('inspectionRequestId')).toBe('23');
    expect(listQuery().has('withoutInspectionRequestOnly')).toBe(false);
    await waitFor(() => expect(requestedPaths()).toContain('/quality/nonconformances/41'));
  });

  it('부적합이 여럿이면 번호로 골라 처분한다', async () => {
    const user = userEvent.setup();
    renderWithProviders(<LotDispositions inspectionRequestId={23} />, {
      fetch: dispositionStub({ secondNonconformance: true }),
    });

    await user.click(await screen.findByRole('button', { name: 'NC-TEST-0042' }));

    await waitFor(() => expect(requestedPaths()).toContain('/quality/nonconformances/42'));
  });

  it('조회에 실패하면 알리고 다시 시도할 수 있다', async () => {
    const user = userEvent.setup();
    renderWithProviders(<LotDispositions inspectionRequestId={23} />, {
      fetch: dispositionStub({ listStatus: 500 }),
    });

    const retry = await screen.findByRole('button', { name: messages.common.retry });
    const before = requestedPaths().length;
    await user.click(retry);

    await waitFor(() => expect(requestedPaths().length).toBeGreaterThan(before));
    expect(screen.queryByRole('region', { name: boxName })).toBeNull();
  });
});
