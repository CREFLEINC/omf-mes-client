import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { LoadingRows } from './list-loading';

describe('표 안 스켈레톤', () => {
  it('표 머리글은 그대로 두고 줄만 채우며, 불러오는 중임을 한 번만 알린다', () => {
    render(
      <table>
        <thead>
          <tr>
            <th scope="col">품목</th>
            <th scope="col">수량</th>
          </tr>
        </thead>
        <LoadingRows label="불러오는 중" columns={2} rows={3} />
      </table>,
    );

    expect(screen.getByRole('columnheader', { name: '품목' })).toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(4);
    expect(screen.getAllByRole('status', { name: '불러오는 중' })).toHaveLength(1);
  });
});
