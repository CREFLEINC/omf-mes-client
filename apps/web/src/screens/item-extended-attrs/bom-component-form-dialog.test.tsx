import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { BomComponentFormDialog } from './bom-component-form-dialog';
import type { BomComponentFormValues } from './bom-component-mappers';
import type { SelectOption } from './types';

vi.mock('../../patterns/item-text');

const ROUTING_OPERATIONS: SelectOption[] = [
  { value: '8001', label: 'Rev 2 · 1. 합성 공정 A' },
  { value: '8002', label: 'Rev 2 · 2. 합성 공정 B' },
];

const values = (overrides: Partial<BomComponentFormValues> = {}): BomComponentFormValues => ({
  routingOperationId: '8002',
  actualUseProcessId: '3001',
  lotTraceRequired: true,
  backflushAllowed: false,
  ...overrides,
});

const renderDialog = (overrides: Partial<Parameters<typeof BomComponentFormDialog>[0]> = {}) => {
  const onChange = vi.fn<(patch: Partial<BomComponentFormValues>) => void>();
  const onSave = vi.fn<() => void>();
  const onClose = vi.fn<() => void>();

  render(
    <BomComponentFormDialog
      itemCode="SYN-ITEM-02"
      itemName="합성 품목 B"
      loadError={null}
      values={values()}
      onChange={onChange}
      routingOperationOptions={() => ROUTING_OPERATIONS}
      fieldErrors={{}}
      banner={null}
      isDirty={false}
      isSaving={false}
      onSave={onSave}
      onClose={onClose}
      {...overrides}
    />,
  );

  return { onChange, onSave, onClose, user: userEvent.setup() };
};

describe('BomComponentFormDialog — 확장 열만 있다 (C14)', () => {
  it('원본 열의 입력칸이 없다', () => {
    renderDialog();

    for (const label of ['순서', '구성품', '소요량', '단위', '손실률', '필수']) {
      expect(screen.queryByLabelText(label)).not.toBeInTheDocument();
    }
  });

  it('투입 공정 · LOT 추적 · 백플러시 컨트롤이 있고 실사용 공정 칸은 없다', () => {
    renderDialog();

    expect(screen.getByLabelText('투입 공정')).toBeInTheDocument();
    expect(screen.queryByLabelText('실사용 공정')).not.toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'LOT 추적 필수' })).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: '백플러시 허용' })).toBeInTheDocument();
  });

  it('폼 컨트롤이 셋뿐이다', () => {
    renderDialog();

    expect(screen.getAllByRole('combobox')).toHaveLength(1);
    expect(screen.getAllByRole('switch')).toHaveLength(2);
    expect(screen.queryAllByRole('textbox')).toHaveLength(0);
    expect(screen.queryAllByRole('spinbutton')).toHaveLength(0);
  });

  it('제목 아래 줄에 고치는 품목의 코드와 이름을 담는다', () => {
    renderDialog();

    expect(screen.getByRole('dialog', { name: /SYN-ITEM-02.*합성 품목 B/ })).toBeInTheDocument();
  });
});

describe('BomComponentFormDialog — 상세를 받기 전에는 저장이 닫혀 있다', () => {
  it('값이 오기 전에는 자리표시를 내고 저장이 닫혀 있다', () => {
    renderDialog({ values: null });

    expect(screen.getByRole('status', { name: '구성품 정보를 불러오는 중' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '저장' })).toBeDisabled();
    expect(screen.queryByLabelText('투입 공정')).not.toBeInTheDocument();
  });

  it('상세 조회 실패는 폼을 밀어낸다', () => {
    renderDialog({ values: null, loadError: <p>조회에 실패했습니다</p> });

    expect(screen.getByText('조회에 실패했습니다')).toBeInTheDocument();
    expect(screen.queryByRole('status', { name: '구성품 정보를 불러오는 중' })).toBeNull();
    expect(screen.getByRole('button', { name: '저장' })).toBeDisabled();
  });

  it('고친 것이 없으면 저장이 닫혀 있다', () => {
    renderDialog({ isDirty: false });

    expect(screen.getByRole('button', { name: '저장' })).toBeDisabled();
  });

  it('고치면 저장이 열린다', () => {
    renderDialog({ isDirty: true });

    expect(screen.getByRole('button', { name: '저장' })).toBeEnabled();
  });

  it('보내는 중에는 저장을 다시 누를 수 없다', () => {
    renderDialog({ isDirty: true, isSaving: true });

    expect(screen.getByRole('button', { name: '저장' })).toBeDisabled();
  });
});

describe('BomComponentFormDialog — 입력', () => {
  it('공정을 고르면 바깥에 알린다', async () => {
    const { onChange, user } = renderDialog();

    await user.click(screen.getByLabelText('투입 공정'));
    await user.click(screen.getByRole('option', { name: 'Rev 2 · 1. 합성 공정 A' }));

    expect(onChange).toHaveBeenCalledWith({ routingOperationId: '8001' });
  });

  it('공정을 비울 수 있다', async () => {
    const { onChange, user } = renderDialog();

    await user.click(screen.getByLabelText('투입 공정'));
    await user.click(screen.getByRole('option', { name: '미지정' }));

    expect(onChange).toHaveBeenCalledWith({ routingOperationId: '' });
  });

  it('확장 표시를 끄면 바깥에 알린다', async () => {
    const { onChange, user } = renderDialog();

    await user.click(screen.getByRole('switch', { name: 'LOT 추적 필수' }));

    expect(onChange).toHaveBeenCalledWith({ lotTraceRequired: false });
  });

  it('저장과 취소가 바깥에 알린다', async () => {
    const { onSave, onClose, user } = renderDialog({ isDirty: true });

    await user.click(screen.getByRole('button', { name: '저장' }));
    expect(onSave).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: '취소' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('공정 흐름이 없으면 투입 공정이 사유 붙은 비활성이다', () => {
    renderDialog({
      routingOperationOptions: () => [],
      routingOperationDisabledReason:
        '등록 공정은 이 품목에 등록된 공정 흐름이 없어 고를 수 없습니다. 공정 흐름을 먼저 등록한 뒤 다시 여세요.',
    });

    const select = screen.getByLabelText('투입 공정');
    expect(select).toBeDisabled();

    const describedBy = select.getAttribute('aria-describedby');
    expect(document.getElementById(describedBy ?? '')?.textContent).toMatch(
      /공정 흐름을 먼저 등록한 뒤 다시 여세요/,
    );
  });

  it.each([['투입 공정', 'routingOperationId']])(
    '%s 의 서버 필드 오류를 그 칸에 낸다',
    (label, field) => {
      renderDialog({ fieldErrors: { [field]: '없는 공정입니다.' } });

      const select = screen.getByLabelText(label);
      expect(select).toHaveAttribute('aria-invalid', 'true');

      const describedBy = select.getAttribute('aria-describedby');
      expect(document.getElementById(describedBy ?? '')?.textContent).toBe('없는 공정입니다.');
    },
  );

  it.each([['투입 공정', 'lotTraceRequired']])(
    '%s 은 다른 칸의 오류로 붉어지지 않는다',
    (label, otherField) => {
      renderDialog({ fieldErrors: { [otherField]: '없는 공정입니다.' } });

      expect(screen.getByLabelText(label)).not.toHaveAttribute('aria-invalid', 'true');
    },
  );

  it('저장 실패 배너를 창 안에 담는다', () => {
    renderDialog({ banner: <p>지금은 저장할 수 없는 상태입니다</p> });

    expect(screen.getByText('지금은 저장할 수 없는 상태입니다')).toBeInTheDocument();
  });
});
