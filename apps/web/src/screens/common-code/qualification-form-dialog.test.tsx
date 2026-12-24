import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { pickDate } from '../../test/date-picker';
import { createQualificationDraft, type QualificationDraft } from './qualification-draft';
import { QualificationFormDialog } from './qualification-form-dialog';

const draft = (overrides: Partial<QualificationDraft> = {}): QualificationDraft => ({
  ...createQualificationDraft(),
  validFrom: '',
  ...overrides,
});

const renderDialog = (overrides: Partial<Parameters<typeof QualificationFormDialog>[0]> = {}) => {
  const onClose = vi.fn<() => void>();
  const onConfirm = vi.fn<(next: QualificationDraft) => void>();
  const props: Parameters<typeof QualificationFormDialog>[0] = {
    draft: draft(),
    isNew: true,
    otherDrafts: [],
    processOptions: [{ value: '6001', label: '합성 공정 A' }],
    certifierOptions: [{ value: '7001', label: 'SYN-LOGIN-01 · 합성 사용자 A' }],
    onClose,
    onConfirm,
    ...overrides,
  };

  render(<QualificationFormDialog {...props} />);

  return { onClose, onConfirm, user: userEvent.setup() };
};

describe('QualificationFormDialog — 확인은 저장이 아니다 (C65)', () => {
  it('확인을 누르면 고친 줄을 바깥에 알린다', async () => {
    const { onConfirm, user } = renderDialog();

    await pickDate(user, screen.getByLabelText('유효 시작'), '2026-08-01');
    await user.click(screen.getByRole('button', { name: '확인' }));

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm.mock.calls[0]?.[0]).toMatchObject({
      validFrom: '2026-08-01',
    });
  });
});

describe('QualificationFormDialog — 입력칸 (C73)', () => {
  it('활성 사용자를 인증자로 선택하거나 비울 수 있다', async () => {
    const { onConfirm, user } = renderDialog({
      draft: draft({ validFrom: '2026-08-01' }),
    });

    await user.click(screen.getByLabelText('인증자'));
    await user.click(screen.getByRole('option', { name: /SYN-LOGIN-01/ }));
    await user.click(screen.getByRole('button', { name: '확인' }));

    expect(onConfirm.mock.calls[0]?.[0].certifiedBy).toBe(7001);
  });
});

describe('QualificationFormDialog — 검증 (C69·C71·C72)', () => {
  it('유효 시작이 비면 확인이 막힌다', async () => {
    const { onConfirm, user } = renderDialog();

    await user.click(screen.getByRole('button', { name: '확인' }));

    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getAllByText('필수 입력 항목입니다.')).toHaveLength(1);
  });

  it('유효 종료가 유효 시작보다 앞서면 두 칸 모두에 오류가 뜬다', async () => {
    const { onConfirm, user } = renderDialog({
      draft: draft({
        validFrom: '2026-08-10',
        validTo: '2026-08-01',
      }),
    });

    await user.click(screen.getByRole('button', { name: '확인' }));

    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getAllByText('유효 종료는 유효 시작과 같거나 그 뒤여야 합니다.')).toHaveLength(2);
  });

  it('유효 종료만 비어 있으면 막지 않는다', async () => {
    const { onConfirm, user } = renderDialog({
      draft: draft({ validFrom: '2026-08-01' }),
    });

    await user.click(screen.getByRole('button', { name: '확인' }));

    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('인증번호가 100자를 넘으면 확인이 막힌다', async () => {
    const { onConfirm, user } = renderDialog({
      draft: draft({
        validFrom: '2026-08-01',
        certificateNo: 'A'.repeat(101),
      }),
    });

    await user.click(screen.getByRole('button', { name: '확인' }));

    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByText('인증번호는 100자를 넘을 수 없습니다.')).toBeInTheDocument();
  });

  it('공정을 비운 자격이 이미 있으면 확인이 막힌다', async () => {
    const existing = draft({ validFrom: '2026-08-01' });
    const { onConfirm, user } = renderDialog({
      draft: draft({ validFrom: '2026-08-02' }),
      otherDrafts: [existing],
    });

    await user.click(screen.getByRole('button', { name: '확인' }));

    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByText(/같은 공정의 자격이 이미 있습니다/)).toBeInTheDocument();
  });

  it('자기 자신은 중복으로 세지 않는다', async () => {
    const editing = draft({ validFrom: '2026-08-01' });
    const { onConfirm, user } = renderDialog({
      draft: editing,
      isNew: false,
      otherDrafts: [editing],
    });

    await user.click(screen.getByRole('button', { name: '확인' }));

    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
