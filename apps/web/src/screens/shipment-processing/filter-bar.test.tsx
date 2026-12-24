import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { pickDate } from '../../test/date-picker';
import { EMPTY_SHIPMENT_PROCESSING_FILTERS } from './candidate-screen-model';
import { ShipmentProcessingFilterBar } from './filter-bar';

describe('ShipmentProcessingFilterBar', () => {
  it('시작일을 채우고 조회를 누르면 값을 그대로 올린다', async () => {
    const user = userEvent.setup();
    const onSearch = vi.fn();

    render(
      <ShipmentProcessingFilterBar
        appliedFilters={EMPTY_SHIPMENT_PROCESSING_FILTERS}
        onSearch={onSearch}
        onReset={vi.fn()}
      />,
    );

    await pickDate(user, screen.getByLabelText('출하일 시작'), '2026-08-24');
    await user.click(screen.getByRole('checkbox', { name: '피킹완료만' }));
    await user.click(screen.getByRole('button', { name: '조회' }));

    expect(onSearch).toHaveBeenCalledWith({
      shipDateFrom: '2026-08-24',
      shipDateTo: '',
      pickingCompleteOnly: false,
    });
  });

  it('초기화를 누르면 onReset을 부른다', async () => {
    const user = userEvent.setup();
    const onReset = vi.fn();

    render(
      <ShipmentProcessingFilterBar
        appliedFilters={{ shipDateFrom: '2026-08-24', shipDateTo: '', pickingCompleteOnly: true }}
        onSearch={vi.fn()}
        onReset={onReset}
      />,
    );

    await user.click(screen.getByRole('button', { name: '초기화' }));

    expect(onReset).toHaveBeenCalled();
  });
});
