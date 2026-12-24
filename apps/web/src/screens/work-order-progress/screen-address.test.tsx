import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderScreen } from './screen-harness';

const t = messages.workOrderProgress;

describe('WorkOrderProgressScreen — 주소 수명', () => {
  describe('마지막 갱신 시각과 갱신', () => {
    it('갱신을 누르면 같은 조회를 다시 한다', async () => {
      const { urls, user } = renderScreen();

      await screen.findByText(/SYN-WO-0007/);
      const before = urls.filter((url) => url.startsWith('/production/work-orders?')).length;
      await user.click(screen.getByRole('button', { name: t.basis.refresh }));

      await waitFor(() => {
        expect(
          urls.filter((url) => url.startsWith('/production/work-orders?')).length,
        ).toBeGreaterThan(before);
      });
    });
  });
});
