import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { HeaderActions } from './header-actions';

const t = messages.shipmentRequestCreate;

describe('HeaderActions', () => {
  it('누르면 상위에 알린다', async () => {
    const onSubmit = vi.fn<() => void>();
    const user = userEvent.setup();

    render(
      <HeaderActions
        summary="2줄"
        shortage={null}
        submitBlockReason={null}
        banner={null}
        created={null}
        onSubmit={onSubmit}
      />,
    );
    await user.click(screen.getByRole('button', { name: t.actions.submit }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});
