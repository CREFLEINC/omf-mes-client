import { messages } from '@omf-mes/i18n';
import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { renderWithProviders } from '../../test/api-harness';
import { toCodeOptions } from './code-options';
import {
  confirmedRound,
  draftRound,
  overallJudgmentCodeValues,
  reinspectionRound,
} from './fixtures';
import { RoundHistory } from './round-history';
import { toInspectionResultRound } from './types';

const t = messages.oqcInspection.history;

describe('RoundHistory', () => {
  it('회차가 하나뿐이면 아무것도 그리지 않는다 — 없는 것을 설명하느라 화면이 길어진다', () => {
    renderWithProviders(
      <RoundHistory rounds={[toInspectionResultRound(confirmedRound)]} currentResultId={null} />,
    );

    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    expect(screen.queryByText(t.heading)).not.toBeInTheDocument();
  });

  it('⭐ 판정을 종합 판정 선택지의 이름으로 보인다 — 선택지에 없는 코드는 코드 그대로다', () => {
    const options = toCodeOptions(overallJudgmentCodeValues).filter(
      (option) => option.value !== 'REJECTED',
    );
    renderWithProviders(
      <RoundHistory
        rounds={[reinspectionRound, confirmedRound].map(toInspectionResultRound)}
        currentResultId={null}
        judgmentOptions={options}
      />,
    );

    const steps = within(screen.getByRole('list')).getAllByRole('listitem');
    const accepted = options.find((option) => option.value === 'ACCEPTED')?.label ?? '';

    expect(accepted).not.toBe('ACCEPTED');
    expect(steps[0]).toHaveTextContent(accepted);
    expect(steps[1]).toHaveTextContent('REJECTED');
  });

  it('회차를 오름차순으로 세우고, 선택지가 없으면 판정 코드를 그대로 보인다', () => {
    renderWithProviders(
      <RoundHistory
        rounds={[reinspectionRound, confirmedRound].map(toInspectionResultRound)}
        currentResultId={null}
      />,
    );

    const steps = within(screen.getByRole('list')).getAllByRole('listitem');

    expect(steps).toHaveLength(2);
    expect(steps[0]).toHaveTextContent(confirmedRound.overallJudgmentCode ?? '');
    expect(steps[1]).toHaveTextContent(reinspectionRound.overallJudgmentCode ?? '');
    expect(steps[0]).toHaveTextContent('합격 480 · 불합격 15 · 보류 5');
  });

  it('수량과 확정 시각을 줄로 가른다 — 붙으면 「5확정」이 값처럼 읽힌다', () => {
    renderWithProviders(
      <RoundHistory
        rounds={[reinspectionRound, confirmedRound].map(toInspectionResultRound)}
        currentResultId={null}
      />,
    );

    const [first] = within(screen.getByRole('list')).getAllByRole('listitem');
    const stacked = first?.querySelector('.stacked-cell');

    expect(stacked).not.toBeNull();

    const lines = within(stacked as HTMLElement);

    expect(lines.getByText('합격 480 · 불합격 15 · 보류 5')).toBeInTheDocument();
    expect(lines.getByText(t.confirmedAt('2026-08-30 08:00'))).toBeInTheDocument();
  });

  it('읽기 전용이다 — 앞 회차를 고치는 자리가 아니므로 누를 것을 두지 않는다', () => {
    renderWithProviders(
      <RoundHistory
        rounds={[reinspectionRound, confirmedRound].map(toInspectionResultRound)}
        currentResultId={null}
      />,
    );

    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('재검사 중에는 회차가 하나여도 앞 회차를 보인다', () => {
    renderWithProviders(
      <RoundHistory
        rounds={[toInspectionResultRound(confirmedRound)]}
        currentResultId={null}
        isReinspecting
      />,
    );

    expect(within(screen.getByRole('list')).getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByText('합격 480 · 불합격 15 · 보류 5')).toBeInTheDocument();
  });

  it('회차가 아예 없으면 재검사 중이라도 그리지 않는다 — 없는 것을 설명하지 않는다', () => {
    renderWithProviders(<RoundHistory rounds={[]} currentResultId={null} isReinspecting />);

    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('확정되지 않은 회차의 확정 시각을 빈칸으로 두지 않는다', () => {
    renderWithProviders(
      <RoundHistory
        rounds={[draftRound, confirmedRound].map(toInspectionResultRound)}
        currentResultId={draftRound.inspectionResultId}
      />,
    );

    expect(screen.getByText(t.notConfirmed)).toBeInTheDocument();
  });
});
