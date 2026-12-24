import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ExistingRequestBanner } from './existing-request-banner';
import { existingRequestFixtures } from './fixtures';
import { toExistingRequestView } from './types';

const t = messages.materialIssueRequest;

const requests = existingRequestFixtures.map(toExistingRequestView);

describe('ExistingRequestBanner — 한 줄(사용자 지시 2026-12-09)', () => {
  it('보이는 두 건보다 전체가 많으면 전체 건수로 말하고 나머지는 「외 N건」', () => {
    render(<ExistingRequestBanner requests={requests} total={9} />);

    const line = screen.getByRole('status');
    expect(line).toHaveTextContent(new RegExp(`${t.warnings.existingRequests(9, '').trim()}`));
    expect(line).toHaveTextContent(t.warnings.existingRequestsMore(7));
  });

  it('「목록에서 보기」는 받은 처리를 부르고, 처리가 없으면 단추를 두지 않는다', async () => {
    const onShow = vi.fn();
    const { rerender } = render(
      <ExistingRequestBanner requests={requests} total={requests.length} onShow={onShow} />,
    );

    await userEvent.click(screen.getByRole('button', { name: t.warnings.existingRequestsShow }));
    expect(onShow).toHaveBeenCalledTimes(1);

    rerender(<ExistingRequestBanner requests={requests} total={requests.length} />);
    expect(screen.queryByRole('button', { name: t.warnings.existingRequestsShow })).toBeNull();
  });
});
