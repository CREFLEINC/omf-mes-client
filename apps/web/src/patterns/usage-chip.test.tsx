import { messages } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ListTable } from './list-table';
import { UsageChip } from './usage-chip';

describe('UsageChip', () => {
  it('목록표 안에서는 On · Off, 밖에서는 사용 여부 이름을 쓴다', () => {
    render(
      <div>
        <UsageChip isActive={false} />
        <ListTable
          label="합성 표"
          storageKey="test:usage-chip"
          columns={[
            {
              key: 'usage',
              header: '사용',
              render: (row: { id: string; isActive: boolean }) => (
                <UsageChip isActive={row.isActive} />
              ),
            },
          ]}
          rows={[
            { id: 'a', isActive: true },
            { id: 'b', isActive: false },
          ]}
          getRowId={(row) => row.id}
        />
      </div>,
    );

    const table = screen.getByRole('table');

    expect(within(table).getByText('On')).toBeInTheDocument();
    expect(within(table).getByText('Off')).toBeInTheDocument();
    expect(screen.getByText(messages.common.usage.inactive)).toBeInTheDocument();
  });
});
