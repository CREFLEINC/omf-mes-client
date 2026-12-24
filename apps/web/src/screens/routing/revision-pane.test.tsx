import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { routingFixtures } from './fixtures';
import { RevisionPane, type RevisionPaneProps } from './revision-pane';

const renderPane = (overrides: Partial<RevisionPaneProps> = {}) => {
  const onViewDetail = vi.fn();
  const onNewRevision = vi.fn();
  const onCreateRouting = vi.fn();

  render(
    <RevisionPane
      revisions={routingFixtures}
      isLoading={false}
      isItemSelected
      selectedRoutingId={null}
      onViewDetail={onViewDetail}
      loadError={null}
      newRevisionDisabledReason={null}
      isCreating={false}
      isPublishing={false}
      onNewRevision={onNewRevision}
      onCreateRouting={onCreateRouting}
      banner={null}
      {...overrides}
    />,
  );

  return { onViewDetail, onNewRevision, onCreateRouting, user: userEvent.setup() };
};

describe('RevisionPane', () => {
  it('기본 Rev 칸은 확정 개정만 고르게 하고, 고른 개정을 상위에 올린다', async () => {
    const onSetDefault = vi.fn();
    const { user } = renderPane({
      revisions: routingFixtures.map((row) => ({ ...row, isDefault: false })),
      onSetDefault,
    });

    const select = screen.getByLabelText('기본 Rev');
    expect(select).toHaveTextContent('미지정');
    await user.click(select);
    expect(screen.getAllByRole('option')).toHaveLength(1);
    expect(screen.getByRole('option', { name: 'Rev 2' })).toBeInTheDocument();
    await user.click(screen.getByRole('option', { name: 'Rev 2' }));

    expect(onSetDefault).toHaveBeenCalledTimes(1);
  });

  it('상세 보기를 누르면 그 Rev 를 알린다', async () => {
    const { onViewDetail, user } = renderPane();

    await user.click(screen.getByRole('button', { name: 'Rev 2 상세 보기' }));

    expect(onViewDetail).toHaveBeenCalledWith(expect.objectContaining({ routingId: 7002 }));
  });

  it('Rev가 1건 이상이면 발행 액션을 눌러 상위에 올린다', async () => {
    const { onNewRevision, user } = renderPane();

    await user.click(screen.getByRole('button', { name: '신규 Rev 발행' }));

    expect(onNewRevision).toHaveBeenCalledTimes(1);
  });

  it('Rev가 0건이면 발행 대신 등록 액션을 내고 눌러 상위에 올린다', async () => {
    const { onCreateRouting, user } = renderPane({ revisions: [] });

    expect(screen.queryByRole('button', { name: '신규 Rev 발행' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Routing 등록' }));

    expect(onCreateRouting).toHaveBeenCalledTimes(1);
  });
});
