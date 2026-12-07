import { messages } from '@omf-mes/i18n';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { renderWithProviders } from '../../test/api-harness';

import { inspectionPlanFixtures } from './fixtures';
import { planToFormValues } from './plan-mappers';
import { PlanPane } from './plan-pane';
import type { PlanFormValues } from './types';

const ITEM_OPTIONS = [
  { value: '5001', label: 'SYN-ITEM-01 · 합성 품목 A' },
  { value: '5002', label: 'SYN-ITEM-02 · 합성 품목 B' },
];
const ROUTING_REVISIONS = [
  { routingId: '7003', routingCode: 'SYN-ROUTE-01', routingVersion: 3, statusCode: 'DRAFT' },
];

const renderPane = (overrides: Partial<Parameters<typeof PlanPane>[0]> = {}) => {
  const onChange = vi.fn<(patch: Partial<PlanFormValues>) => void>();
  const onSave = vi.fn<() => void>();
  const onCancel = vi.fn<() => void>();

  /* 품목 칸은 서버에서 검색하는 선택칸이라 API 맥락이 있어야 선다(사용자 지시 2026-11-04). */
  const { unmount } = renderWithProviders(
    <PlanPane
      mode="edit"
      plan={inspectionPlanFixtures[0]!}
      values={planToFormValues(inspectionPlanFixtures[0]!)}
      onChange={onChange}
      fieldErrors={{}}
      banner={null}
      optionsNotice={null}
      itemOptions={ITEM_OPTIONS}
      routingRevisions={ROUTING_REVISIONS}
      routingDisabledReason={null}
      codeLockReason={null}
      isDirty={false}
      isSaving={false}
      onSave={onSave}
      onCancel={onCancel}
      {...overrides}
    />,
  );

  return { onChange, onSave, onCancel, unmount, user: userEvent.setup() };
};

describe('PlanPane — 표시', () => {
  it('상세 값으로 폼을 채운다', () => {
    renderPane();

    expect(screen.getByLabelText('기준코드')).toHaveValue('SYN-PLAN-01');
    expect(screen.getByLabelText('기준명')).toHaveValue('합성 검사기준 A');
  });

  /* 승인 기능은 걷었다(omf-all-around#357) — 승인 여부를 내지 않는다. */
  it('승인 여부를 내지 않는다', () => {
    renderPane({
      plan: inspectionPlanFixtures[2]!,
      values: planToFormValues(inspectionPlanFixtures[2]!),
    });

    expect(screen.queryByText(/승인됨/)).not.toBeInTheDocument();
    expect(screen.queryByText('미승인')).not.toBeInTheDocument();
  });

  it('사용 여부를 값 표기로 낸다', () => {
    renderPane({
      plan: inspectionPlanFixtures[2]!,
      values: planToFormValues(inspectionPlanFixtures[2]!),
    });

    expect(screen.getByText('미사용')).toBeInTheDocument();
  });

  /* 서버가 채우는 값을 미리 지어내 보이지 않는다. */
  it('등록 폼에서는 사용 여부를 내지 않는다', () => {
    renderPane({
      mode: 'create',
      plan: null,
      values: {
        inspectionPlanCode: '',
        inspectionPlanName: '',
        inspectionTypeCode: '',
        itemId: '',
        processId: '',
        routingId: '',
        defaultSkip: false,
        rohsFlag: null,
      },
    });

    expect(screen.queryByText('미사용')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '기준 추가' })).toBeInTheDocument();
  });

  it('필수 칸에 필수 표시가 붙는다', () => {
    renderPane();

    expect(screen.getByLabelText('기준코드')).toHaveAttribute('aria-required');
    expect(screen.getByLabelText('기준명')).toHaveAttribute('aria-required');
    expect(screen.getByRole('combobox', { name: '검사 유형' })).toHaveAttribute('aria-required');
  });

  /* PQC 기준은 제품에 붙는다 — 공정 칸이 없다(사용자 결정 2026-11-04). */
  it('검사 유형과 관계없이 공정 칸을 두지 않는다', () => {
    renderPane({
      values: {
        ...planToFormValues(inspectionPlanFixtures[0]!),
        inspectionTypeCode: 'PQC',
        processId: '',
      },
    });
    expect(screen.queryByRole('combobox', { name: '공정' })).toBeNull();
  });

  /* 비어 있는 필수 칸은 처음부터 테두리만 빨갛다 — 글은 띄우지 않는다(사용자 지시 2026-11-04). */
  it('비어 있는 필수 칸은 빨간 테두리가 선다', () => {
    renderPane({
      mode: 'create',
      plan: null,
      values: {
        ...planToFormValues(inspectionPlanFixtures[0]!),
        inspectionPlanName: '',
        inspectionTypeCode: '',
      },
    });

    expect(screen.getByLabelText('기준명')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('combobox', { name: '검사 유형' })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(screen.getByLabelText('기준코드')).not.toHaveAttribute('aria-invalid', 'true');
  });
});

describe('PlanPane — 잠금과 사유', () => {
  /* 잠금 사유는 문장 대신 칸 이름 오른쪽 「변경 불가」 라벨 — 문장은 마우스 · 화면 읽기로(사용자 지시 2026-11-24). */
  it('코드 잠금은 그 칸 이름 오른쪽 「변경 불가」 라벨로 붙고 다른 칸은 열려 있다', () => {
    renderPane({ codeLockReason: '지금은 코드를 바꿀 수 없습니다.' });

    /* 잠긴 코드는 입력칸이 아니라 글자로 낸다(사용자 지시 2026-11-30). */
    expect(screen.queryByRole('textbox', { name: '기준코드' })).toBeNull();
    const code = screen.getByLabelText('기준코드');
    expect(screen.getByLabelText('기준명')).toBeEnabled();
    /* 칸 이름 옆 「변경 불가」 라벨은 두지 않는다(omf-all-around#360) — 사유는 숨긴 설명으로만. */
    expect(screen.queryByText('변경 불가')).toBeNull();
    expect(code).toHaveAccessibleDescription('지금은 코드를 바꿀 수 없습니다.');
  });

  /* 품목을 고르기 전에는 라우팅 칸도 안내 문구도 두지 않는다(사용자 지시 2026-11-05). */
  it('품목을 고르지 않으면 라우팅 칸과 안내가 없다', () => {
    renderPane({
      values: { ...planToFormValues(inspectionPlanFixtures[0]!), itemId: '' },
      routingDisabledReason: '품목을 선택하면 라우팅이 표시됩니다.',
    });

    expect(screen.queryByText('라우팅')).not.toBeInTheDocument();
    expect(screen.queryByText('품목을 선택하면 라우팅이 표시됩니다.')).not.toBeInTheDocument();
  });

  /* 라우팅이 없는 품목이면 칸을 두지 않는다(사용자 지시 2026-11-05). */
  it('품목에 라우팅이 없으면 라우팅 칸이 없다', () => {
    renderPane({
      values: { ...planToFormValues(inspectionPlanFixtures[0]!), routingId: '' },
      routingRevisions: [],
      autoRoutingId: null,
    });

    expect(screen.queryByText('라우팅')).not.toBeInTheDocument();
  });

  /* 라우팅은 고르지 않는다 — 자동으로 채운 Rev 를 글자로만 보인다(사용자 지시 2026-11-04). */
  it('품목이 있으면 라우팅을 고르는 칸 없이 글자로만 보인다(입력칸 아님)', () => {
    renderPane({
      values: { ...planToFormValues(inspectionPlanFixtures[0]!), routingId: '7003' },
      autoRoutingId: '7003',
    });

    expect(screen.queryByRole('combobox', { name: '라우팅' })).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: '라우팅' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('라우팅')).toHaveTextContent('코드 SYN-ROUTE-01 · 버전 Rev 3');
    /* 상태는 라벨(칩) 형식이다(사용자 지시 2026-11-04). */
    expect(within(screen.getByLabelText('라우팅')).getByText('작성중')).toBeInTheDocument();
  });
});

describe('PlanPane — 편집', () => {
  it('기준명을 고치면 그 값만 알린다', async () => {
    const { onChange, user } = renderPane();

    await user.type(screen.getByLabelText('기준명'), 'X');

    expect(onChange).toHaveBeenCalledWith({ inspectionPlanName: '합성 검사기준 AX' });
  });

  /* 품목은 칸에서 바로 검색해 고른다 — 창이 열리지 않는다(사용자 지시 2026-11-04). 품목은 필수라 「전 품목 공통」이 없다(omf-all-around#366). */
  it('지정된 품목의 이름을 칸에 보이고, 「전 품목 공통」 선택지는 없다', async () => {
    const { user } = renderPane({
      values: { ...planToFormValues(inspectionPlanFixtures[0]!), itemId: '5002' },
    });

    const field = screen.getByRole('combobox', { name: '품목' });
    expect(field).toHaveTextContent('SYN-ITEM-02 · 합성 품목 B');

    await user.click(field);
    expect(
      await screen.findByRole('searchbox', { name: messages.common.selectSearch }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('option', { name: '전 품목 공통' })).not.toBeInTheDocument();
  });

  it('고친 것이 없으면 저장과 취소가 모두 비활성이다', () => {
    renderPane();

    expect(screen.getByRole('button', { name: '저장' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '취소' })).toBeDisabled();
  });

  it('고친 것이 있으면 저장을 누를 수 있다', async () => {
    const { onSave, user } = renderPane({ isDirty: true });

    await user.click(screen.getByRole('button', { name: '저장' }));

    expect(onSave).toHaveBeenCalled();
  });

  it('필드 오류를 그 칸 옆에 낸다', () => {
    renderPane({ fieldErrors: { inspectionPlanCode: '이미 사용 중인 코드입니다.' } });

    expect(screen.getByText('이미 사용 중인 코드입니다.')).toBeInTheDocument();
  });
});

describe('PlanPane — 기본 생략(omf-all-around#212)', () => {
  const t = messages.inspectionStandard;

  it('PQC 기준이면 저장된 값(옛 생략 허용)으로 켜져 있고, 누르면 그 값을 바꾼다', async () => {
    const pqc = inspectionPlanFixtures[1]!;
    const { onChange, user } = renderPane({ plan: pqc, values: planToFormValues(pqc) });

    const box = screen.getByRole('checkbox', { name: t.fields.defaultSkip });
    expect(box).toBeChecked();
    await user.click(box);
    expect(onChange).toHaveBeenCalledWith({ defaultSkip: false });
  });

  it.each(['IQC', 'OQC'])('%s 기준에도 체크가 선다', (code) => {
    const plan = inspectionPlanFixtures.find((row) => row.inspectionTypeCode === code)!;
    renderPane({ plan, values: planToFormValues(plan) });
    expect(screen.getByRole('checkbox', { name: t.fields.defaultSkip })).toBeInTheDocument();
  });

  it('검사 유형을 고르기 전에도 체크가 보인다(#255)', () => {
    renderPane({
      mode: 'create',
      plan: null,
      values: {
        inspectionPlanCode: '',
        inspectionPlanName: '',
        inspectionTypeCode: '',
        itemId: '',
        processId: '',
        routingId: '',
        defaultSkip: false,
        rohsFlag: null,
      },
    });
    expect(screen.getByRole('checkbox', { name: t.fields.defaultSkip })).toBeInTheDocument();
  });

  /* 확정한 버전이 있으면 기준코드 · 품목을 바꿀 수 없다 — 두 칸을 글자로만 낸다(사용자 지시 2026-11-30). */
  it('확정한 버전이 있으면 기준코드와 품목을 글자로만 보이고 기준명은 열려 있다', () => {
    renderPane({ identityLocked: true });

    expect(screen.queryByRole('textbox', { name: '기준코드' })).toBeNull();
    expect(screen.getByLabelText('품목').tagName).toBe('P');
    expect(screen.getByLabelText('기준명')).toBeEnabled();
  });
});
