import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { BatchResultView } from './batch-result';
import { BatchRetryDialog } from './batch-retry-dialog';

const renderDialog = (props: Partial<Parameters<typeof BatchRetryDialog>[0]> = {}) => {
  const onClose = vi.fn();
  const onConfirm = vi.fn();
  render(
    <BatchRetryDialog
      open
      onClose={onClose}
      onConfirm={onConfirm}
      selectedCount={3}
      isSaving={false}
      result={null}
      banner={null}
      {...props}
    />,
  );

  return { onClose, onConfirm, user: userEvent.setup() };
};

const resultView = (overrides: Partial<BatchResultView> = {}): BatchResultView => ({
  summary: '2건의 재처리를 요청했습니다. 1건은 요청하지 못했습니다.',
  failed: [{ label: 'SAMPLE-KEY-0003', reasons: ['상태가 맞지 않습니다'] }],
  isAllSucceeded: false,
  ...overrides,
});

describe('BatchRetryDialog — 확인 단계', () => {
  it('확인을 누르면 보낸다', async () => {
    const { onConfirm, user } = renderDialog();

    await user.click(screen.getByRole('button', { name: '일괄 재처리' }));

    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('바깥 어둠을 눌러도 닫히지 않는다', async () => {
    const { onClose, user } = renderDialog();

    await user.click(screen.getByRole('dialog'));

    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('BatchRetryDialog — 결과 단계', () => {
  it('결과 단계에서도 바깥 어둠으로 닫히지 않는다 — 건별 사유가 이 창에만 있다', async () => {
    const { onClose, user } = renderDialog({ result: resultView() });

    await user.click(screen.getByRole('dialog'));

    expect(onClose).not.toHaveBeenCalled();
  });
});
