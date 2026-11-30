import { messages } from '@omf-mes/i18n';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { inspectionPlanVersionFixtures } from './fixtures';
import { resolveVersionStatus } from './plan-version-status';
import type { VersionFormValues } from './types';
import { VersionFormPane } from './version-form-pane';
import { emptyVersionFormValues, versionToFormValues } from './version-mappers';

const renderPane = (overrides: Partial<Parameters<typeof VersionFormPane>[0]> = {}) => {
  const onChange = vi.fn<(patch: Partial<VersionFormValues>) => void>();
  const onSave = vi.fn<() => void>();
  const onCancel = vi.fn<() => void>();

  render(
    <VersionFormPane
      mode="edit"
      planVersion={2}
      status={resolveVersionStatus('DRAFT')}
      values={versionToFormValues(inspectionPlanVersionFixtures[0]!)}
      onChange={onChange}
      fieldErrors={{}}
      banner={null}
      isDirty={false}
      isSaving={false}
      onSave={onSave}
      onCancel={onCancel}
      showAql
      {...overrides}
    />,
  );

  return { onChange, onSave, onCancel, user: userEvent.setup() };
};

describe('VersionFormPane — 샘플 비율 표기', () => {
  /**
   * ⭐ **라벨의 뜻 자체를 잰다.** 구현과 같은 문면 상수만 질의하면 그 상수가 「샘플 수량」으로
   * 돌아가도 시험이 함께 움직인다. 비율·백분율을 담고 수량을 배제하는 것이 이 칸의 잣대다.
   */
  it('라벨이 비율과 백분율 단위를 담고 수량으로 읽히지 않는다', () => {
    renderPane();

    const label = messages.inspectionStandard.fields.samplingRatio;

    expect(label).toContain('비율');
    expect(label).toContain('%');
    expect(label).not.toMatch(/수량|개수/);
    expect(screen.getByLabelText(label)).toBeInTheDocument();
    expect(screen.queryByLabelText(/샘플 수량/)).not.toBeInTheDocument();
  });

  /*
   * 「비율이 아니라 개수」를 밝히던 보조 안내를 정의째 없앴다 — 그 한 줄의 존재 이유가
   * 「확정은 비율인데 받는 값은 수량」이라는 어긋남이었고 #201 이 그것을 해소했다.
   */
  it('옛 보조 안내가 화면에 없다', () => {
    renderPane();

    // 음성 단언은 짝 양성과 같은 시점에 잰다 — 칸이 실제로 그려졌음을 먼저 확인한다.
    expect(screen.getByLabelText('샘플 비율(%)')).toBeInTheDocument();
    expect(screen.queryByText(/비율\(%\)이 아니라/)).not.toBeInTheDocument();
    expect(screen.queryByText(/검사할 개수입니다/)).not.toBeInTheDocument();
  });

  it('저장된 값을 그대로 낸다 — 100으로 곱하거나 나누지 않는다', () => {
    renderPane();

    const input = screen.getByLabelText('샘플 비율(%)');

    expect(input).toHaveValue(30);
    expect(input).not.toHaveValue(0.3);
    expect(input).not.toHaveValue(3000);
  });

  /*
   * `step` 기본값 1 은 소수를 브라우저 단에서 막는다 — 계약이 double 이다(#201 ③).
   *
   * **jsdom 은 step 제약을 실제로 강제하지 않는다**(실측 — `step` 을 지워도
   * `validity.stepMismatch` 가 거짓이다). 그래서 여기서는 속성이 실제 잣대이고,
   * 브라우저가 소수를 받는지는 사람 확인 몫이다. 대신 소수 값이 자릿수 그대로 그려지는지는 잰다.
   */
  it('숫자 입력칸이 소수를 막지 않는다', () => {
    renderPane({ values: versionToFormValues(inspectionPlanVersionFixtures[1]!) });

    const input = screen.getByLabelText<HTMLInputElement>('샘플 비율(%)');

    expect(input).toHaveValue(2.5);
    expect(input).toHaveAttribute('type', 'number');
    expect(input).toHaveAttribute('step', 'any');
  });

  /* 0 은 이제 허용되지 않는 값이라 `min={0}`은 거짓 안내다. 상한만 브라우저에 알린다. */
  it('상한 100이 걸려 있고 하한 0은 걸려 있지 않다', () => {
    renderPane();

    const input = screen.getByLabelText('샘플 비율(%)');

    expect(input).toHaveAttribute('max', '100');
    expect(input).not.toHaveAttribute('min');
  });
});

describe('VersionFormPane — 샘플링 방법 (omf-all-around#103)', () => {
  it('전수검사면 샘플 비율 칸이 잠긴다', () => {
    renderPane({
      values: {
        ...versionToFormValues(inspectionPlanVersionFixtures[0]!),
        samplingMethodCode: 'FULL_INSPECTION',
      },
    });

    expect(screen.getByLabelText('샘플 비율(%)')).toBeDisabled();
  });

  it('샘플 방식이면 샘플 비율 칸이 열린다', () => {
    renderPane({
      values: {
        ...versionToFormValues(inspectionPlanVersionFixtures[0]!),
        samplingMethodCode: 'SAMPLE_BY_UNIT',
      },
    });

    expect(screen.getByLabelText(/샘플 비율/)).toBeEnabled();
  });

  /* omf-all-around#264 — AQL 샘플링은 판정 수를 표로 정한다. */
  it('AQL 샘플링으로 바꾸면 검사 수준을 G-II 로 채우고 비율 · 판정 수를 비운다', async () => {
    const { onChange, user } = renderPane();

    await user.click(screen.getByRole('combobox', { name: '검사 방식' }));
    await user.click(screen.getByRole('option', { name: 'AQL 샘플링' }));

    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        samplingMethodCode: 'AQL',
        aqlInspectionLevelCode: 'G-II',
        samplingRatio: '',
        acceptanceNumber: '',
        rejectionNumber: '',
      }),
    );
  });

  it('AQL 샘플링이면 AQL · 검사 수준을 고르고 판정 수 칸은 잠긴다', () => {
    renderPane({
      values: {
        ...versionToFormValues(inspectionPlanVersionFixtures[0]!),
        samplingMethodCode: 'AQL',
        aqlValue: '0.4',
        aqlInspectionLevelCode: 'G-II',
      },
    });

    expect(screen.getByRole('combobox', { name: /AQL 검사 수준/ })).toBeEnabled();
    expect(screen.getByLabelText('합격 허용 불량 수')).toBeDisabled();
    // 불합격 판정 불량 수는 칸이 없다 — 합격 허용 불량 수 + 1 로 정해진다(사용자 지시 2026-11-30).
    expect(screen.queryByLabelText('불합격 판정 불량 수')).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/샘플 비율/)).not.toBeInTheDocument();
  });

  /* AQL 은 IQC 기준에서만 쓴다(사용자 지시 · omf-all-around#264). */
  it('IQC 기준이 아니면 AQL 샘플링 선택지와 AQL 칸이 없다', async () => {
    const { user } = renderPane({ showAql: false });

    expect(screen.queryByLabelText('AQL')).not.toBeInTheDocument();
    await user.click(screen.getByRole('combobox', { name: '검사 방식' }));
    expect(screen.queryByRole('option', { name: 'AQL 샘플링' })).not.toBeInTheDocument();
    expect(screen.getByRole('option', { name: '전수검사' })).toBeInTheDocument();
  });

  it('전수검사로 바꾸면 비율을 함께 비운다', async () => {
    const { onChange, user } = renderPane();

    await user.click(screen.getByRole('combobox', { name: '검사 방식' }));
    await user.click(screen.getByRole('option', { name: '전수검사' }));

    expect(onChange).toHaveBeenCalledWith({
      samplingMethodCode: 'FULL_INSPECTION',
      aqlInspectionLevelCode: '',
      samplingRatio: '',
      samplingQty: '',
    });
  });
});

describe('VersionFormPane — 상태 표기', () => {
  it('확정된 상태 배지만 낸다', () => {
    renderPane();

    expect(screen.getByText('작성중')).toBeInTheDocument();
    expect(screen.queryByText(/상태 표시는 임시입니다/)).not.toBeInTheDocument();
  });

  /* 서버가 채우는 값을 미리 지어내 보이지 않는다. */
  it('등록 폼에서는 판 번호와 상태를 내지 않는다', () => {
    renderPane({
      mode: 'create',
      planVersion: null,
      status: null,
      values: emptyVersionFormValues(),
    });

    expect(screen.queryByText('버전 2')).not.toBeInTheDocument();
    expect(screen.queryByText('작성중')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '버전 등록' })).toBeInTheDocument();
  });
});

describe('VersionFormPane — 상태 잠금', () => {
  it('확정 버전은 전 입력이 잠기고 푸는 방법을 안내한다', () => {
    renderPane({ status: resolveVersionStatus('CONFIRMED') });

    expect(screen.getByLabelText('샘플 비율(%)')).toBeDisabled();
    // 적용 시작일 · 종료일은 칸이 없다(사용자 지시 2026-11-30).
    expect(screen.queryByLabelText('적용 시작일')).toBeNull();
    expect(screen.getByLabelText('AQL')).toBeDisabled();
    expect(
      screen.getByText('확정된 버전은 고칠 수 없습니다. 바꾸려면 「신규 버전 발행」을 누르세요.'),
    ).toBeInTheDocument();
  });

  it('사용 중지 버전은 다른 문구로 안내한다', () => {
    renderPane({ status: resolveVersionStatus('OBSOLETE') });

    expect(
      screen.getByText(
        '사용 중지된 버전은 고칠 수 없습니다. 바꾸려면 「신규 버전 발행」을 누르세요.',
      ),
    ).toBeInTheDocument();
  });

  /* 잠금 직전에 고친 값이 남아 있을 수 있어 저장도 함께 막는다. */
  it('잠긴 버전에서는 고친 것이 있어도 저장이 막힌다', () => {
    renderPane({ status: resolveVersionStatus('CONFIRMED'), isDirty: true });

    expect(screen.getByRole('button', { name: '저장' })).toBeDisabled();
  });

  it('작성중 버전에서는 입력이 열린다', () => {
    renderPane();

    expect(screen.getByLabelText('샘플 비율(%)')).toBeEnabled();
    expect(screen.getByRole('combobox', { name: '검사 방식' })).toBeEnabled();
  });
});

describe('VersionFormPane — 편집', () => {
  it('값을 고치면 그 값만 알린다', () => {
    const { onChange } = renderPane();

    fireEvent.change(screen.getByLabelText('샘플 비율(%)'), { target: { value: '40' } });

    expect(onChange).toHaveBeenCalledWith({ samplingRatio: '40' });
  });

  it('필드 오류를 그 칸 옆에 낸다', () => {
    renderPane({
      fieldErrors: { acceptanceNumber: '합격 허용 불량 수는 0 이상의 숫자여야 합니다.' },
    });

    expect(screen.getByText('합격 허용 불량 수는 0 이상의 숫자여야 합니다.')).toBeInTheDocument();
  });

  it('고친 것이 없으면 저장과 취소가 모두 비활성이다', () => {
    renderPane();

    expect(screen.getByRole('button', { name: '저장' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '취소' })).toBeDisabled();
  });

  /* 검사 주기 · 주기 값 · 주기 단위는 기록용이라 입력을 걷었다(omf-all-around#263). */
  it('검사 주기 · 주기 값 · 주기 단위 칸이 없다', () => {
    renderPane();

    const t = messages.inspectionStandard.fields;
    expect(screen.queryByText(t.inspectionFrequency)).not.toBeInTheDocument();
    expect(screen.queryByText(t.frequencyIntervalValue)).not.toBeInTheDocument();
    expect(screen.queryByText(t.frequencyIntervalUom)).not.toBeInTheDocument();
  });
});
