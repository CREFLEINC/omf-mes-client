import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { inspectionPlanVersionFixtures } from './fixtures';
import { resolveVersionStatus } from './plan-version-status';
import type { VersionFormValues } from './types';
import { VersionFormPane } from './version-form-pane';
import { versionToFormValues } from './version-mappers';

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

describe('VersionFormPane — 샘플링 방법 (omf-all-around#103)', () => {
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

describe('VersionFormPane — 편집', () => {
  it('값을 고치면 그 값만 알린다', () => {
    const { onChange } = renderPane();

    fireEvent.change(screen.getByLabelText('샘플 비율(%)'), { target: { value: '40' } });

    expect(onChange).toHaveBeenCalledWith({ samplingRatio: '40' });
  });
});
