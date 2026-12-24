import { messages } from '@omf-mes/i18n';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { inspectionPlanVersionFixtures } from './fixtures';
import { versionToFormValues } from './version-mappers';
import { VersionGuideRow } from './version-setting-row';

const t = messages.inspectionStandard;

describe('검사 지시문 줄', () => {
  const values = {
    ...versionToFormValues(inspectionPlanVersionFixtures[0]!),
    guideText: '장갑 착용',
  };

  it('수정 모드에서는 같은 자리가 입력 칸이고, 친 글을 넘긴다', () => {
    const onChange = vi.fn();
    render(<VersionGuideRow values={values} edit={{ onChange }} />);

    const field = screen.getByRole('textbox', { name: t.fields.guideText });
    expect(field).toHaveValue('장갑 착용');
    fireEvent.change(field, { target: { value: '보안경 착용' } });
    expect(onChange).toHaveBeenCalledWith('보안경 착용');
  });
});
