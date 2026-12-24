import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { LookupResult } from './lookups';
import { reasonCodeValueFixtures } from './fixtures';
import { ReasonPane } from './reason-pane';

const reasons: LookupResult = {
  entries: reasonCodeValueFixtures.map((value) => ({
    value: value.code,
    label: value.codeName,
    isActive: true,
  })),
  truncated: false,
  isError: false,
  isLoading: false,
  refetch: vi.fn(),
};

const renderPane = (override: Partial<Parameters<typeof ReasonPane>[0]> = {}) =>
  render(
    <ReasonPane
      reasons={reasons}
      reasonCode=""
      onChangeReason={vi.fn()}
      remarks=""
      onChangeRemarks={vi.fn()}
      isLocked={false}
      {...override}
    />,
  );

describe('ReasonPane', () => {
  it('한 그룹으로 돈다 — 하나를 고르면 앞서 고른 것이 풀린다', async () => {
    const user = userEvent.setup();
    const onChangeReason = vi.fn<(value: string) => void>();

    renderPane({ reasonCode: reasonCodeValueFixtures[0]!.code, onChangeReason });

    const [first, second] = screen.getAllByRole('radio');

    expect(first).toBeChecked();
    expect(second).not.toBeChecked();

    await user.click(second!);

    expect(onChangeReason).toHaveBeenCalledWith(reasonCodeValueFixtures[1]!.code);
  });
});
