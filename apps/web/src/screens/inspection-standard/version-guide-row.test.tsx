import { messages, setLocale } from '@omf-mes/i18n';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { inspectionPlanVersionFixtures } from './fixtures';
import { versionToFormValues } from './version-mappers';
import { GUIDE_TEXT_MAX, VersionGuideRow } from './version-setting-row';

const t = messages.inspectionStandard;

/**
 * omf-all-around#252 · #261 — 지시문은 한 칸이다. 읽을 때는 글, 수정 모드에서는 같은 자리가 입력 칸이다(사용자 결정 2026-12-07
 * 시안 B — 종전 「지시문 수정」 창).
 */
describe('검사 지시문 줄', () => {
  const values = {
    ...versionToFormValues(inspectionPlanVersionFixtures[0]!),
    guideText: '장갑 착용',
  };

  it('지시문 한 칸을 보인다 — 화면 언어와 상관없다', () => {
    setLocale('vi');
    try {
      const { container } = render(<VersionGuideRow values={values} />);
      expect(
        [...container.querySelectorAll('.inspection-standard-guide-text')].map(
          (line) => line.textContent,
        ),
      ).toEqual(['장갑 착용']);
      /* 읽기에는 고치는 단추가 없다 — [수정]은 버전 띠에 하나. */
      expect(screen.queryByRole('button')).not.toBeInTheDocument();
    } finally {
      setLocale('ko');
    }
  });

  it('비어 있으면 흐린 한 줄 「등록된 지시문이 없습니다」만 보인다', () => {
    render(<VersionGuideRow values={{ ...values, guideText: '' }} />);

    expect(screen.getByText(t.versionSection.guideNoneTitle)).toBeInTheDocument();
  });

  it('수정 모드에서는 같은 자리가 입력 칸이고, 친 글을 넘긴다', () => {
    const onChange = vi.fn();
    render(<VersionGuideRow values={values} edit={{ onChange }} />);

    const field = screen.getByRole('textbox', { name: t.fields.guideText });
    expect(field).toHaveValue('장갑 착용');
    fireEvent.change(field, { target: { value: '보안경 착용' } });
    expect(onChange).toHaveBeenCalledWith('보안경 착용');
  });

  it(`${String(GUIDE_TEXT_MAX)}자를 넘으면 칸이 알린다`, () => {
    render(
      <VersionGuideRow
        values={{ ...values, guideText: '가'.repeat(GUIDE_TEXT_MAX + 1) }}
        edit={{ onChange: vi.fn() }}
      />,
    );

    expect(screen.getByText(t.versionSection.guideTooLong(GUIDE_TEXT_MAX))).toBeInTheDocument();
  });
});
