import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ChannelPane } from './channel-pane';
import { channelItems, makeEquipment } from './fixtures';
import type { ChannelFilters } from './types';

const t = messages.collectionChannel;

const equipment = makeEquipment(3001, 'EQ-101', '가상 성형기 1호');

const filters = (overrides: Partial<ChannelFilters> = {}): ChannelFilters => ({
  includeInactive: false,
  unmappedOnly: false,
  ...overrides,
});

const renderPane = (props: Partial<Parameters<typeof ChannelPane>[0]> = {}) =>
  render(
    <ChannelPane
      equipment={equipment}
      channels={channelItems}
      isLoading={false}
      filters={filters()}
      onChangeFilters={() => undefined}
      limitNote={null}
      onAdd={() => undefined}
      onEdit={() => undefined}
      canImport
      onImport={() => undefined}
      onChangeActivation={() => undefined}
      loadError={null}
      {...props}
    />,
  );

describe('채널 줄 고르기', () => {
  it('줄 어디를 눌러도 그 채널의 수정 창을 열고 사용 단추는 줄을 고르지 않는다', async () => {
    const user = userEvent.setup();
    const onEdit = vi.fn();
    const onChangeActivation = vi.fn();
    renderPane({ onEdit, onChangeActivation });

    await user.click(screen.getByText('배럴 온도'));
    expect(onEdit).toHaveBeenCalledWith(channelItems[2]);

    await user.click(
      screen.getByRole('button', {
        name: t.activation.deactivateLabel('CYCLE_TIME'),
      }),
    );
    expect(onChangeActivation).toHaveBeenCalledWith(channelItems[0]);
    expect(onEdit).toHaveBeenCalledOnce();
  });
});
