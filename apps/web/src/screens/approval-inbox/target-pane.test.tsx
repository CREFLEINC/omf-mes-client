import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { TargetPane } from './target-pane';

const t = messages.approvalInbox;

const renderPane = (
  props: Partial<ComponentProps<typeof TargetPane>> = {},
): { onOpen: ReturnType<typeof vi.fn> } => {
  const onOpen = vi.fn();

  render(
    <TargetPane
      name="합성 대상 문서 가"
      openState={{ kind: 'open', path: '/synthetic/target' }}
      onOpen={onOpen}
      {...props}
    />,
  );

  return { onOpen };
};

describe('TargetPane', () => {
  it('열 수 있으면 그 경로를 들고 부른다', async () => {
    const user = userEvent.setup();
    const { onOpen } = renderPane();

    const open = screen.getByRole('button', { name: t.target.open });

    expect(open).toBeEnabled();

    await user.click(open);

    expect(onOpen).toHaveBeenCalledExactlyOnceWith('/synthetic/target');
  });
});
