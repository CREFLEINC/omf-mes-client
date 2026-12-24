import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import {
  EMPTY_LOADING_INFO_DRAFT,
  LoadingInfoPane,
  type WarehouseResolution,
} from './loading-info-pane';
import type { LookupResult } from './lookups';

const emptyLookup: LookupResult = {
  entries: [],
  truncated: false,
  isError: false,
  isLoading: false,
};

describe('LoadingInfoPane', () => {
  it('입력칸을 고치면 onChange를 부른다', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(
      <LoadingInfoPane
        draft={EMPTY_LOADING_INFO_DRAFT}
        onChange={onChange}
        workerLookup={emptyLookup}
        carrierLookup={emptyLookup}
        warehouseResolution={{ kind: 'NONE' }}
      />,
    );

    await user.type(screen.getByLabelText('차량번호'), 'A');

    expect(onChange).toHaveBeenCalledWith({ vehicleNo: 'A' });
  });

  it('창고가 둘 이상이면 경고 배너와 필수 선택칸을 낸다', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const resolution: WarehouseResolution = {
      kind: 'AMBIGUOUS',
      options: [
        { warehouseId: 1001, label: 'WH-01 · X' },
        { warehouseId: 1002, label: 'WH-02 · Y' },
      ],
    };

    render(
      <LoadingInfoPane
        draft={EMPTY_LOADING_INFO_DRAFT}
        onChange={onChange}
        workerLookup={emptyLookup}
        carrierLookup={emptyLookup}
        warehouseResolution={resolution}
      />,
    );

    expect(screen.getByText(/활성 창고가 여러 곳입니다/)).toBeInTheDocument();
    await user.click(screen.getByLabelText('출하 창고'));
    await user.click(screen.getByRole('option', { name: 'WH-02 · Y' }));

    expect(onChange).toHaveBeenCalledWith({ warehouseId: '1002' });
  });
});
