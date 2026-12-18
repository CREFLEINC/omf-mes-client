import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { SYNTHETIC_SESSION } from '../../test/session-harness';
import { WORK_ORDER_PROGRESS_PATH } from './filters';
import { renderScreen } from './screen-harness';

const t = messages.workOrderProgress;

const MASTERS = {
  '/mdm/plants': [
    { plantId: 11, plantCode: 'P1', plantName: '부품', businessUnitId: 1, isActive: true },
    { plantId: 12, plantCode: 'P2', plantName: 'OA', businessUnitId: 1, isActive: true },
  ],
  '/mdm/code-values': [
    { codeValueId: 1, codeGroupId: 1, code: 'P2', codeName: 'P2', displayOrder: 1, isActive: true },
  ],
  '/mdm/production-lines': [
    { productionLineId: 1, plantId: 11, lineCode: 'L1', lineName: '부품 라인' },
    { productionLineId: 2, plantId: 12, lineCode: 'L2', lineName: 'OA 라인' },
  ],
};

const workOrderCalls = (urls: string[]): URLSearchParams[] =>
  urls
    .filter((url) => url.startsWith('/production/work-orders?'))
    .map((url) => new URL(url, 'http://localhost').searchParams);

describe('W/O 진행현황 — 지금 사업부의 공장 것만', () => {
  afterEach(() => globalThis.localStorage.clear());

  it('목록과 상태별 건수를 모두 그 공장으로 묻고, 공장을 정하기 전에는 묻지 않는다', async () => {
    const { urls } = renderScreen({
      session: { ...SYNTHETIC_SESSION, scopes: [] },
      masters: MASTERS,
      route: `${WORK_ORDER_PROGRESS_PATH}?st=SYN_RUN`,
    });

    await waitFor(() => {
      expect(workOrderCalls(urls).some((query) => query.get('size') === '1')).toBe(true);
      expect(workOrderCalls(urls).some((query) => query.get('withProgress') === 'true')).toBe(true);
    });
    expect(workOrderCalls(urls).map((query) => query.get('plantId'))).not.toContain(null);
    expect(new Set(workOrderCalls(urls).map((query) => query.get('plantId')))).toEqual(
      new Set(['12']),
    );
  });

  it('라인 선택지도 그 공장 것만 보인다', async () => {
    const { user } = renderScreen({
      session: { ...SYNTHETIC_SESSION, scopes: [] },
      masters: MASTERS,
    });
    await screen.findByText(/SYN-WO-0007/);

    await user.click(screen.getByRole('combobox', { name: t.filters.productionLine }));
    const options = within(await screen.findByRole('listbox'));

    expect(await options.findByText('OA 라인')).toBeInTheDocument();
    expect(options.queryByText('부품 라인')).not.toBeInTheDocument();
  });
});
