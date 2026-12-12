import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { DayBadge } from './day-badge';
import type { DayStatus } from './day-status';

const t = messages.workCalendar.grid.status;

const renderBadge = (status: DayStatus) => {
  const { container } = render(<DayBadge status={status} />);

  return container.firstElementChild as HTMLElement;
};

describe('DayBadge', () => {
  it('네 모양이 서로 다른 문구를 낸다', () => {
    const labels = (['unset', 'working', 'holiday', 'partial'] as DayStatus[]).map(
      (status) => renderBadge(status).textContent,
    );

    expect(new Set(labels).size).toBe(4);
  });

  it('「미설정」과 「가동」을 같은 결로 그리지 않는다', () => {
    expect(renderBadge('unset').className).not.toBe(renderBadge('working').className);
    expect(screen.getByText(t.unset)).toBeInTheDocument();
  });

  it('네 결이 서로 다르다', () => {
    const classes = (['unset', 'working', 'holiday', 'partial'] as DayStatus[]).map(
      (status) => renderBadge(status).className,
    );

    expect(new Set(classes).size).toBe(4);
  });

  it('부분 가동을 휴무와 다른 결로 그린다', () => {
    expect(renderBadge('partial').className).not.toBe(renderBadge('holiday').className);
  });
});
