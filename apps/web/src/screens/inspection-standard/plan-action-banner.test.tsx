import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { PlanActionBanner } from './plan-action-banner';

describe('PlanActionBanner', () => {
  it('충돌이면 원인 문구와 「최신 불러오기」를 낸다', async () => {
    const onReload = vi.fn<() => void>();
    render(
      <PlanActionBanner
        error={{ kind: 'conflict', cause: 'user', message: '' }}
        onReload={onReload}
      />,
    );

    expect(
      screen.getByText('다른 사용자가 먼저 저장했습니다. 최신 내용을 불러온 뒤 다시 저장하세요.'),
    ).toBeInTheDocument();

    await userEvent.setup().click(screen.getByRole('button', { name: '최신 불러오기' }));

    expect(onReload).toHaveBeenCalled();
  });
});
