import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SaveErrorBanner } from './save-error-banner';

const reloadName = messages.conflict.reloadAction;

describe('SaveErrorBanner', () => {
  it('충돌에는 「최신 불러오기」와 입력이 사라진다는 안내가 함께 나온다', async () => {
    const onReload = vi.fn();
    render(
      <SaveErrorBanner
        error={{ kind: 'conflict', cause: 'user', message: '' }}
        onReload={onReload}
      />,
    );

    expect(screen.getByText(messages.conflict.reloadNote)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: reloadName }));

    expect(onReload).toHaveBeenCalledTimes(1);
  });
});
