import { fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../test/api-harness';
import { InspectionGuideNotice } from './inspection-guide';

describe('검사 안내 문구', () => {
  const renderNotice = (guides: Record<string, unknown>[] | undefined) =>
    renderWithProviders(<InspectionGuideNotice inspectionRequestId={7} />, {
      fetch: createStubFetch([
        {
          match: (request) => new URL(request.url).pathname === '/quality/inspection-requests/7',
          respond: () =>
            jsonResponse({
              inspectionRequestId: 7,
              ...(guides === undefined ? {} : { inspectionGuides: guides }),
            }),
        },
      ]),
    });

  describe('2줄 접기', () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    const drawnLines = (lines: number) => {
      vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(lines * 16);
      vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(
        Math.min(lines, 2) * 16,
      );
    };

    it('2줄을 넘으면 「펼치기」로 펼치고 「접기」로 다시 접는다', async () => {
      drawnLines(5);
      renderNotice([{ scopeCode: 'ITEM', guideText: '1\n2\n3\n4\n5' }]);

      const note = await screen.findByRole('note', { name: '검사 안내' });
      const body = note.querySelector('.inspection-guide-blocks');
      expect(body).not.toHaveAttribute('data-expanded');

      fireEvent.click(await screen.findByRole('button', { name: '펼치기' }));
      expect(body).toHaveAttribute('data-expanded', 'true');

      fireEvent.click(screen.getByRole('button', { name: '접기' }));
      expect(body).not.toHaveAttribute('data-expanded');
      expect(screen.getByRole('button', { name: '펼치기' })).toBeInTheDocument();
    });
  });
});
