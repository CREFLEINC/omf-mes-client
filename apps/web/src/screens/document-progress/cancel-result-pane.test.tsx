import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { CancelResultPane } from './cancel-result-pane';
import type { CancelExecutionView } from './types';

const t = messages.documentProgress;

const REVERSED: CancelExecutionView = {
  statusCode: 'SYN_STATUS_CANCELLED',
  reversed: true,
  reversalTransactionNo: 'SYN-TX-9501',
  reversalBusinessDate: '2026-08-07',
};

const renderPane = (overrides: Partial<CancelExecutionView> = {}) =>
  render(<CancelResultPane result={{ ...REVERSED, ...overrides }} statusName={(code) => code} />);

describe('CancelResultPane — reversed가 두 문면을 가른다 · C4-12', () => {
  it('참이면 원장에 역트랜잭션이 생겼다고 말한다', () => {
    renderPane();

    expect(screen.getByText(t.executionResult.reversedTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.executionResult.notReversedTitle)).not.toBeInTheDocument();
  });

  it('거짓이면 원장에 아무것도 생기지 않았다고 말한다', () => {
    renderPane({ reversed: false, reversalTransactionNo: null, reversalBusinessDate: null });

    expect(screen.getByText(t.executionResult.notReversedTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.executionResult.reversedTitle)).not.toBeInTheDocument();
  });

  it('참이면 역트랜잭션 번호와 영업일이 함께 보인다', () => {
    renderPane();

    expect(screen.getByText(t.ledger.pair('SYN-TX-9501', '2026-08-07'))).toBeInTheDocument();
  });

  it('영업일만 빠지면 원장을 찾을 수 없다고 말한다', () => {
    renderPane({ reversalBusinessDate: null });

    expect(screen.getByText(t.ledger.noBusinessDate('SYN-TX-9501'))).toBeInTheDocument();
  });

  it('번호만 빠지면 그 사실을 말한다', () => {
    renderPane({ reversalTransactionNo: null });

    expect(screen.getByText(t.ledger.noTransactionNo('2026-08-07'))).toBeInTheDocument();
  });

  it('둘 다 없으면 값 없음 표식이 선다', () => {
    renderPane({ reversalTransactionNo: null, reversalBusinessDate: null });

    expect(screen.getByText(t.values.empty)).toBeInTheDocument();
  });

  it('거짓이면 원장 칸이 서지 않는다', () => {
    renderPane({ reversed: false, reversalTransactionNo: null, reversalBusinessDate: null });

    expect(screen.queryByText(t.executionResult.ledger)).not.toBeInTheDocument();
    expect(screen.getByText(t.executionResult.notReversedDescription)).toBeInTheDocument();
  });

  it('문서 상태 코드를 그대로 낸다', () => {
    renderPane({ statusCode: 'SYN_STATUS_OTHER' });

    expect(screen.getByText('SYN_STATUS_OTHER')).toBeInTheDocument();
  });

  it('구획에 이름이 있다', () => {
    renderPane();

    expect(screen.getByRole('group', { name: t.executionResult.label })).toBeInTheDocument();
  });
});
