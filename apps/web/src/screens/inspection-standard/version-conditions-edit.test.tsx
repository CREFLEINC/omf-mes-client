import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { DetailHead } from '../../patterns/detail-head';
import type { VersionFormValues } from './types';
import { emptyVersionFormValues } from './version-mappers';
import { versionConditionEditCells } from './version-conditions-edit';

const ratioVersion: VersionFormValues = {
  ...emptyVersionFormValues(),
  samplingMethodCode: 'SAMPLE_BY_LOT',
  samplingRatio: '30',
  acceptanceNumber: '0',
};

const renderCells = (values: VersionFormValues, baseline: VersionFormValues) => {
  const onChange = vi.fn();
  const { cells } = versionConditionEditCells({
    values,
    baseline,
    onChange,
    fieldErrors: {},
    showAql: true,
  });
  render(<DetailHead label="운영 조건" cells={cells} />);
  return onChange;
};

/* 시료 n — 검사 방식 칸 없이 n 으로 방식을 정한다(사용자 결정 2026-12-07). 비우면 저장된 비율 · 방식으로 되돌린다. */
describe('versionConditionEditCells — 시료 n', () => {
  it('비율 판에서 n 을 치면 비율을 비우고, 다시 비우면 저장된 비율 · 방식으로 돌아간다', () => {
    const typing = renderCells(ratioVersion, ratioVersion);
    fireEvent.change(screen.getByLabelText('시료 n'), { target: { value: '8' } });
    expect(typing).toHaveBeenCalledWith({ samplingQty: '8', samplingRatio: '' });
  });

  it('n 을 비우면 비율 판은 비율로, 수량만 있던 판은 전수로 돌아간다', () => {
    const typed = { ...ratioVersion, samplingRatio: '', samplingQty: '8' };
    const fromRatio = renderCells(typed, ratioVersion);
    fireEvent.change(screen.getByLabelText('시료 n'), { target: { value: '' } });
    expect(fromRatio).toHaveBeenCalledWith({
      samplingQty: '',
      samplingRatio: '30',
      samplingMethodCode: 'SAMPLE_BY_LOT',
    });
  });

  it('전수검사 판에서 n 을 치면 제품 단위 샘플링이 된다', () => {
    const full = emptyVersionFormValues();
    const onChange = renderCells(full, full);
    fireEvent.change(screen.getByLabelText('시료 n'), { target: { value: '5' } });
    expect(onChange).toHaveBeenCalledWith({
      samplingQty: '5',
      samplingRatio: '',
      samplingMethodCode: 'SAMPLE_BY_UNIT',
    });
  });

  it('지시문 오류는 운영 조건 알림에 되풀이하지 않는다', () => {
    const { errorLines } = versionConditionEditCells({
      values: ratioVersion,
      baseline: ratioVersion,
      onChange: vi.fn(),
      fieldErrors: { guideText: '지시문 오류', acceptanceNumber: '합격 수 오류' },
      showAql: true,
    });
    expect(errorLines.map((line) => line.key)).toEqual(['acceptanceNumber']);
  });
});
