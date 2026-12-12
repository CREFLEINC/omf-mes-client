import { normalizeApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { WriteErrorBanner, describeWriteError, writeFailureTitle } from './write-error-banner';

const t = messages.notificationCenter;

describe('describeWriteError', () => {
  it('갈래마다 다른 사유를 낸다', () => {
    expect(describeWriteError({ kind: 'network' })).toBe(messages.httpError.offline);
    expect(describeWriteError({ kind: 'http', status: 403 })).toBe(messages.httpError.forbidden);
    expect(
      describeWriteError(
        normalizeApiError(403, {
          errors: [
            {
              scope: 'screen',
              code: 'PERMISSION_DENIED',
              message: '이 공장에 대한 데이터 권한이 없습니다.',
            },
          ],
        }),
      ),
    ).toBe(`${messages.httpError.forbidden} 이 공장에 대한 데이터 권한이 없습니다.`);
    expect(describeWriteError({ kind: 'http', status: 500, message: '합성 서버 사유' })).toBe(
      '합성 서버 사유',
    );
  });

  it('없는 알림에는 다시 조회하라고 말한다', () => {
    expect(describeWriteError({ kind: 'http', status: 404 })).toBe(t.writeError.notFound);
    expect(describeWriteError({ kind: 'http', status: 500, message: '' })).not.toBe(
      t.writeError.notFound,
    );
  });

  it('빈 문구와 공백뿐인 문구를 걸러 낸다', () => {
    expect(describeWriteError({ kind: 'http', status: 500, message: '' })).toBe(
      messages.httpError.description,
    );
    expect(describeWriteError({ kind: 'http', status: 500, message: '   ' })).toBe(
      messages.httpError.description,
    );
    expect(describeWriteError({ kind: 'conflict', cause: 'user', message: '  ' })).toBe(
      messages.httpError.description,
    );
  });

  it('여러 오류를 이을 때 공백뿐인 항목을 잇기 전에 걸러 낸다', () => {
    expect(
      describeWriteError({
        kind: 'validation',
        errors: [
          { scope: 'screen', code: 'SYN_CODE_A', message: '  ' },
          { scope: 'screen', code: 'SYN_CODE_B', message: '합성 사유 나' },
        ],
      }),
    ).toBe('합성 사유 나');
  });
});

describe('writeFailureTitle', () => {
  it('요청이 실패하면 못 바꿨다고 말한다', () => {
    expect(writeFailureTitle('request', 'read')).toBe(t.writeError.readTitle);
    expect(writeFailureTitle('request', 'allRead')).toBe(t.writeError.allReadTitle);
  });

  it('되먹임이 실패하면 바꿨다는 사실을 지우지 않는다', () => {
    expect(writeFailureTitle('feedback', 'read')).toBe(t.writeError.readFeedbackTitle);
    expect(writeFailureTitle('feedback', 'allRead')).toBe(t.writeError.allReadFeedbackTitle);
  });

  it('네 자리가 전부 다른 문면이다 — 무엇이 막혔는지 가릴 수 있어야 한다', () => {
    const titles = [
      writeFailureTitle('request', 'read'),
      writeFailureTitle('request', 'allRead'),
      writeFailureTitle('feedback', 'read'),
      writeFailureTitle('feedback', 'allRead'),
    ];

    expect(new Set(titles).size).toBe(4);
  });
});

describe('WriteErrorBanner', () => {
  it('제목과 사유를 함께 낸다', () => {
    render(
      <WriteErrorBanner
        error={{ kind: 'http', status: 403 }}
        title={writeFailureTitle('request', 'read')}
      />,
    );

    expect(screen.getByText(t.writeError.readTitle)).toBeInTheDocument();
    expect(screen.getByText(messages.httpError.forbidden)).toBeInTheDocument();
  });

  it('다시 시도 액션을 두지 않는다', () => {
    render(
      <WriteErrorBanner
        error={{ kind: 'network' }}
        title={writeFailureTitle('request', 'allRead')}
      />,
    );

    expect(screen.getByText(t.writeError.allReadTitle)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: messages.common.retry })).not.toBeInTheDocument();
  });
});
