import { messages } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { declaredColWidth } from '../../test/col-width';
import { progressStep, progressStepFixtures } from './fixtures';
import { buildStepColumns, formatStepAt, StepsPane } from './steps-pane';

const t = messages.documentProgress;

const keepCode = (code: string): string => code;

const rowTexts = (stepCode: string): string[] =>
  [...screen.getByRole('row', { name: new RegExp(stepCode) }).querySelectorAll('td')].map(
    (cell) => cell.textContent ?? '',
  );

describe('buildStepColumns — 열 구성과 폭', () => {
  const columns = buildStepColumns(keepCode);

  it('네 열이다 — 단계 · 시각 · 처리자 · 원장', () => {
    expect(columns.map((column) => column.key)).toEqual([
      'stepCode',
      'occurredAt',
      'actorName',
      'ledger',
    ]);
  });

  it('원장 열만 남는 폭을 받는다', () => {
    expect(
      columns.filter((column) => column.width === undefined).map((column) => column.key),
    ).toEqual(['ledger']);
  });

  it('선언한 폭이 렌더 산출물의 열 폭과 같다', () => {
    const { container } = render(<StepsPane stepName={keepCode} steps={progressStepFixtures} />);
    const rendered = [...container.querySelectorAll('col')].map((col) =>
      declaredColWidth(col.style.width),
    );

    expect(rendered).toEqual(columns.map((column) => column.width ?? ''));
  });
});

describe('formatStepAt', () => {
  it('날짜와 분까지만 남기고 공장 시각으로 낸다 — 같은 순간이면 offset이 달라도 같다', () => {
    expect(formatStepAt('2026-08-06T09:14:00+09:00')).toBe('2026-08-06 07:14');
    expect(formatStepAt('2026-08-06T00:14:00Z')).toBe('2026-08-06 07:14');
    expect(formatStepAt('2026-08-06T09:14:00Z')).toBe('2026-08-06 16:14');
  });

  it('형식이 아니면 원문을 그대로 낸다', () => {
    expect(formatStepAt('SYN-NOT-A-DATE')).toBe('SYN-NOT-A-DATE');
  });
});

describe('StepsPane', () => {
  it('응답 차례 그대로 그린다', () => {
    render(<StepsPane stepName={keepCode} steps={progressStepFixtures} />);

    const rows = screen.getAllByRole('row').slice(1);

    expect(rows.map((row) => row.querySelector('td')?.textContent)).toEqual([
      'SYN_STEP_REGISTERED',
      'SYN_STEP_POSTED',
      'SYN_STEP_CHECKED',
      'SYN_STEP_CLOSED',
    ]);
  });

  it('단계를 상태 코드 이름으로 낸다', () => {
    const names = new Map([['SYN_STEP_POSTED', '전기완료']]);
    render(
      <StepsPane
        stepName={(code) => names.get(code) ?? code}
        steps={[progressStep({ stepCode: 'SYN_STEP_POSTED' })]}
      />,
    );

    expect(screen.getByText('전기완료')).toBeInTheDocument();
    expect(screen.queryByText('SYN_STEP_POSTED')).not.toBeInTheDocument();
  });

  it('이름을 모르는 단계는 코드를 그대로 낸다', () => {
    render(
      <StepsPane stepName={keepCode} steps={[progressStep({ stepCode: 'SYN_STEP_UNKNOWN' })]} />,
    );

    expect(screen.getByText('SYN_STEP_UNKNOWN')).toBeInTheDocument();
  });

  it('행위자 이름을 그대로 낸다', () => {
    render(<StepsPane stepName={keepCode} steps={progressStepFixtures} />);

    expect(rowTexts('SYN_STEP_REGISTERED')).toContain('홍길동');
  });

  it('행위자 이름이 비면 사람이 하지 않은 단계라고 적는다', () => {
    render(<StepsPane stepName={keepCode} steps={progressStepFixtures} />);

    const texts = rowTexts('SYN_STEP_POSTED');

    expect(texts).toContain(t.steps.systemActor);
    expect(texts.filter((text) => text === 'SYN_STEP_POSTED')).toHaveLength(1);
  });

  it('원장 번호와 영업일이 한 칸에 함께 보인다', () => {
    render(<StepsPane stepName={keepCode} steps={progressStepFixtures} />);

    const ledgerCell = rowTexts('SYN_STEP_REGISTERED').at(-1) ?? '';

    expect(ledgerCell).toContain('SYN-TX-9001');
    expect(ledgerCell).toContain('2026-08-06');
  });

  it('영업일이 없으면 그 사실이 번호와 함께 보인다', () => {
    render(<StepsPane stepName={keepCode} steps={progressStepFixtures} />);

    expect(rowTexts('SYN_STEP_CHECKED').at(-1)).toBe(t.ledger.noBusinessDate('SYN-TX-9003'));
  });

  it('원장을 만들지 않은 단계는 값 없음 표식이다', () => {
    render(<StepsPane stepName={keepCode} steps={progressStepFixtures} />);

    expect(rowTexts('SYN_STEP_CLOSED').at(-1)).toBe(t.values.empty);
  });

  it('원장으로 가는 손잡이와 안내 줄이 없다', () => {
    const { container } = render(<StepsPane stepName={keepCode} steps={progressStepFixtures} />);

    expect(container.querySelector('p.field-note')).toBeNull();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('경과가 없으면 빈 상태 문구가 보인다', () => {
    render(<StepsPane stepName={keepCode} steps={[]} />);

    expect(screen.getByText(t.steps.emptyTitle)).toBeInTheDocument();
  });

  it('앞 줄이 사라져도 뒷줄의 DOM 노드가 그대로 남는다', () => {
    const { rerender } = render(<StepsPane stepName={keepCode} steps={progressStepFixtures} />);
    const kept = screen.getByRole('row', { name: /SYN_STEP_CLOSED/ });

    rerender(<StepsPane stepName={keepCode} steps={progressStepFixtures.slice(1)} />);

    expect(screen.getByRole('row', { name: /SYN_STEP_CLOSED/ })).toBe(kept);
  });

  it('단계 코드가 같아도 시각이 다르면 다른 행으로 본다', () => {
    const early = progressStep({ occurredAt: '2026-08-06T09:00:00+09:00' });
    const late = progressStep({ occurredAt: '2026-08-06T18:00:00+09:00' });

    const { rerender } = render(<StepsPane stepName={keepCode} steps={[early, late]} />);
    const before = screen.getByRole('row', { name: /16:00/ });

    rerender(<StepsPane stepName={keepCode} steps={[late]} />);

    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(2);
    expect(screen.getByRole('row', { name: /16:00/ })).toBe(before);
  });
});
