import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { inspectionPlanVersionFixtures } from './fixtures';
import { VersionPane } from './version-pane';

const renderPane = (overrides: Partial<Parameters<typeof VersionPane>[0]> = {}) => {
  const onSelect = vi.fn<(id: number) => void>();
  const onNewRevision = vi.fn<() => void>();
  const onCreateVersion = vi.fn<() => void>();

  render(
    <VersionPane
      versions={inspectionPlanVersionFixtures}
      isLoading={false}
      isPlanSelected
      selectedVersionId={null}
      onSelect={onSelect}
      loadError={null}
      newRevisionDisabledReason={null}
      newRevisionNotice={null}
      isCreating={false}
      isPublishing={false}
      onNewRevision={onNewRevision}
      onCreateVersion={onCreateVersion}
      banner={null}
      {...overrides}
    />,
  );

  return { onSelect, onNewRevision, onCreateVersion, user: userEvent.setup() };
};

describe('VersionPane — 목록', () => {
  it('버전과 상태 두 열만 낸다', () => {
    renderPane();

    const headers = screen.getAllByRole('columnheader').map((cell) => cell.textContent);
    expect(headers).toEqual(['버전', '상태']);
  });

  it('버전을 누르면 그 버전 번호를 알린다', async () => {
    const { onSelect, user } = renderPane();

    await user.click(screen.getByRole('button', { name: '버전 1' }));

    expect(onSelect).toHaveBeenCalledWith(4001);
  });
});

describe('VersionPane — 신규 버전 두 갈래', () => {
  it('「버전 등록」을 누르면 상위에 알린다', async () => {
    const { onCreateVersion, user } = renderPane({ versions: [] });

    await user.click(screen.getByRole('button', { name: '버전 등록' }));

    expect(onCreateVersion).toHaveBeenCalled();
  });

  it('「신규 버전 발행」을 누르면 상위에 알린다', async () => {
    const { onNewRevision, user } = renderPane();

    await user.click(screen.getByRole('button', { name: '신규 버전 발행' }));

    expect(onNewRevision).toHaveBeenCalled();
  });
});
