import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createStubFetch, renderWithProviders } from '../../test/api-harness';
import { OUTBOX_REJECTED_KEY, type RejectedRecord } from '../../patterns/outbox';
import { OutboxRejectionsScreen } from './screen';

const store = vi.hoisted(() => new Map<string, string>());

vi.mock('../../patterns/local-store', () => ({
  readLocal: (key: string) => Promise.resolve(store.get(key) ?? null),
  writeLocal: (key: string, value: string) => {
    store.set(key, value);
    return Promise.resolve();
  },
  removeLocal: (key: string) => {
    store.delete(key);
    return Promise.resolve();
  },
}));

const record = (overrides: Partial<RejectedRecord> = {}): RejectedRecord => ({
  entry: {
    id: 'e-1',
    label: '설비 고장 보고',
    idempotencyKey: 'key-1',
    method: 'POST',
    path: '/maintenance/breakdowns',
    body: {},
    occurredAt: '2026-09-01T02:30:00.000Z',
    confirmation: 'pending',
  },
  error: {
    kind: 'validation',
    errors: [
      { scope: 'field', field: 'symptom', code: 'required', message: '증상을 입력해 주세요' },
    ],
  },
  cascaded: false,
  rejectedAt: '2026-09-01T03:00:00.000Z',
  ...overrides,
});

const seed = (records: RejectedRecord[]) => {
  store.set(OUTBOX_REJECTED_KEY, JSON.stringify(records));
};

const render = () =>
  renderWithProviders(
    <MemoryRouter>
      <OutboxRejectionsScreen />
    </MemoryRouter>,
    { fetch: createStubFetch([]) },
  );

beforeEach(() => {
  store.clear();
});

const valueOf = (scope: HTMLElement, label: string): string =>
  within(scope).getByText(label).parentElement?.querySelector('dd')?.textContent ?? '';

describe('전송 실패한 기록 화면', () => {
  it('무엇이 언제 왜 실패했는지 보인다', async () => {
    seed([record()]);

    render();

    expect(await screen.findByText('설비 고장 보고')).toBeInTheDocument();
    expect(screen.getByText('증상을 입력해 주세요')).toBeInTheDocument();
    expect(screen.getByText(/09-01/)).toBeInTheDocument();
  });

  it('서버가 사유를 주지 않아도 실패했다고 말한다', async () => {
    seed([record({ error: { kind: 'http', status: 500 } })]);

    render();

    expect(await screen.findByText(/전송했지만 등록되지 않았습니다/)).toBeInTheDocument();
  });

  it('앞 기록에 딸려 실패한 것임을 말한다', async () => {
    seed([record({ cascaded: true, error: { kind: 'http', status: 0 } })]);

    render();

    expect(
      await screen.findByText('앞 기록이 실패해 이 기록도 전송하지 못했습니다'),
    ).toBeInTheDocument();
    expect(screen.getByText('앞 기록이 전송되지 않아 처리할 수 없습니다.')).toBeInTheDocument();
  });

  it('다시 보내는 단추를 두지 않는다', async () => {
    seed([record()]);

    render();

    expect(await screen.findByText('설비 고장 보고')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /다시 보내/ })).not.toBeInTheDocument();
  });

  it('내리면 목록에서도 보관소에서도 빠진다', async () => {
    seed([record(), record({ entry: { ...record().entry, id: 'e-2', label: '고장 사진' } })]);

    render();

    await userEvent.click((await screen.findAllByRole('button', { name: '목록에서 제거' }))[0]!);

    await waitFor(() => {
      expect(screen.queryByText('고장 사진')).not.toBeInTheDocument();
    });
    expect(store.get(OUTBOX_REJECTED_KEY)).not.toContain('고장 사진');
    expect(screen.getByText('설비 고장 보고')).toBeInTheDocument();
  });

  it('실패한 것이 없으면 없다고 말한다', async () => {
    render();

    expect(await screen.findByText('전송 실패한 기록이 없습니다.')).toBeInTheDocument();
  });

  const failed = () =>
    record({
      entry: {
        ...record().entry,
        label: '입하 등록',
        method: 'POST',
        path: '/logistics/inbound-receipts',
        idempotencyKey: 'key-9',
      },
      error: {
        kind: 'http',
        status: 401,
        code: 'PERMISSION_DENIED',
        message: '로그인이 필요합니다.',
      },
    });

  it('상세를 열면 요청과 응답 코드와 오류 내용를 보인다', async () => {
    seed([failed()]);

    render();

    await userEvent.click(await screen.findByRole('button', { name: '상세 보기' }));

    const details = screen.getByRole('group', { name: '상세' });

    expect(within(details).getByText('POST /logistics/inbound-receipts')).toBeInTheDocument();
    expect(within(details).getByText('401')).toBeInTheDocument();
    expect(within(details).getByText('PERMISSION_DENIED')).toBeInTheDocument();
    expect(within(details).getByText('로그인이 필요합니다.')).toBeInTheDocument();
    expect(within(details).getByText('key-9')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: '상세 닫기' }));

    expect(screen.queryByRole('group', { name: '상세' })).not.toBeInTheDocument();
  });

  it('중복으로 거절되면 상태와 코드와 걸린 범위를 보인다', async () => {
    seed([
      record({
        error: {
          kind: 'validation',
          status: 400,
          errors: [
            {
              scope: 'screen',
              code: 'UNIQUE_VIOLATION',
              message: '이미 있는 값입니다.',
              uniqueScope: ['plantId', 'lotNo'],
            },
          ],
        },
      }),
    ]);

    render();

    await userEvent.click(await screen.findByRole('button', { name: '상세 보기' }));

    const details = screen.getByRole('group', { name: '상세' });

    expect(valueOf(details, '응답 코드')).toBe('400');
    expect(valueOf(details, '오류 코드')).toBe('UNIQUE_VIOLATION');
    expect(valueOf(details, '오류 항목')).toBe('plantId, lotNo');
  });

  it('칸을 짚어 거절되면 그 칸 이름을 보인다', async () => {
    seed([
      record({
        error: {
          kind: 'validation',
          status: 400,
          errors: [
            {
              scope: 'field',
              field: 'lines.0.receivedQty',
              code: 'QTY_EXCEEDS_ORDERED',
              message: '발주 수량과 허용치를 넘습니다.',
            },
          ],
        },
      }),
    ]);

    render();

    await userEvent.click(await screen.findByRole('button', { name: '상세 보기' }));

    const details = screen.getByRole('group', { name: '상세' });

    expect(valueOf(details, '응답 코드')).toBe('400');
    expect(valueOf(details, '오류 코드')).toBe('QTY_EXCEEDS_ORDERED');
    expect(valueOf(details, '오류 항목')).toBe('lines.0.receivedQty');
  });

  it('여러 항목이 와도 코드와 오류 항목을 한 항목에서 뽑는다', async () => {
    seed([
      record({
        error: {
          kind: 'validation',
          status: 400,
          errors: [
            {
              scope: 'screen',
              code: 'UNIQUE_VIOLATION',
              message: '이미 있는 값입니다.',
              uniqueScope: ['plantId', 'lotNo'],
            },
            { scope: 'field', field: 'receivedQty', code: 'RANGE', message: '범위를 벗어납니다' },
          ],
        },
      }),
    ]);

    render();

    await userEvent.click(await screen.findByRole('button', { name: '상세 보기' }));

    const details = screen.getByRole('group', { name: '상세' });

    expect(valueOf(details, '오류 코드')).toBe('UNIQUE_VIOLATION');
    expect(valueOf(details, '오류 항목')).toBe('plantId, lotNo');
  });

  it('코드 없는 항목이 앞에 와도 코드를 가진 항목을 대표로 삼는다', async () => {
    seed([
      record({
        error: {
          kind: 'validation',
          status: 400,
          errors: [
            { scope: 'screen', code: '', message: '처리할 수 없습니다' },
            {
              scope: 'field',
              field: 'receivedQty',
              code: 'QTY_EXCEEDS_ORDERED',
              message: '발주 수량과 허용치를 넘습니다.',
            },
          ],
        },
      }),
    ]);

    render();

    await userEvent.click(await screen.findByRole('button', { name: '상세 보기' }));

    const details = screen.getByRole('group', { name: '상세' });

    expect(valueOf(details, '오류 코드')).toBe('QTY_EXCEEDS_ORDERED');
    expect(valueOf(details, '오류 항목')).toBe('receivedQty');
  });

  it('오류 항목이 빈 문자열로 오면 범위를 대신 보인다', async () => {
    seed([
      record({
        error: {
          kind: 'validation',
          status: 400,
          errors: [
            {
              scope: 'screen',
              field: '   ',
              code: 'UNIQUE_VIOLATION',
              message: '이미 있는 값입니다.',
              uniqueScope: ['plantId', 'lotNo'],
            },
          ],
        },
      }),
    ]);

    render();

    await userEvent.click(await screen.findByRole('button', { name: '상세 보기' }));

    expect(valueOf(screen.getByRole('group', { name: '상세' }), '오류 항목')).toBe(
      'plantId, lotNo',
    );
  });

  it('잠긴 상태도 상태와 코드와 오류 항목을 보인다', async () => {
    seed([
      record({
        error: {
          kind: 'stateLocked',
          status: 422,
          errors: [
            {
              scope: 'field',
              field: 'statusCode',
              code: 'STATE_LOCKED',
              message: '확정된 뒤에는 고칠 수 없습니다',
            },
          ],
        },
      }),
    ]);

    render();

    await userEvent.click(await screen.findByRole('button', { name: '상세 보기' }));

    const details = screen.getByRole('group', { name: '상세' });

    expect(valueOf(details, '응답 코드')).toBe('422');
    expect(valueOf(details, '오류 코드')).toBe('STATE_LOCKED');
    expect(valueOf(details, '오류 항목')).toBe('statusCode');
  });

  it('코드가 전부 비어 있어도 오류 항목은 보인다', async () => {
    seed([
      record({
        error: {
          kind: 'validation',
          status: 400,
          errors: [
            { scope: 'field', field: 'receivedQty', code: '  ', message: '고칠 수 없습니다' },
          ],
        },
      }),
    ]);

    render();

    await userEvent.click(await screen.findByRole('button', { name: '상세 보기' }));

    const details = screen.getByRole('group', { name: '상세' });

    expect(valueOf(details, '오류 코드')).toBe('없음');
    expect(valueOf(details, '오류 항목')).toBe('receivedQty');
  });

  it('잠긴 갈래는 그 코드를 가진 항목을 대표로 삼는다', async () => {
    seed([
      record({
        error: {
          kind: 'stateLocked',
          status: 422,
          errors: [
            { scope: 'field', field: 'receivedQty', code: 'RANGE', message: '범위를 벗어납니다' },
            {
              scope: 'field',
              field: 'statusCode',
              code: 'STATE_LOCKED',
              message: '확정된 뒤에는 고칠 수 없습니다',
            },
          ],
        },
      }),
    ]);

    render();

    await userEvent.click(await screen.findByRole('button', { name: '상세 보기' }));

    const details = screen.getByRole('group', { name: '상세' });

    expect(valueOf(details, '오류 코드')).toBe('STATE_LOCKED');
    expect(valueOf(details, '오류 항목')).toBe('statusCode');
  });

  it('잠긴 사유에 칸이 없으면 오류 항목을 지어내지 않는다', async () => {
    seed([
      record({
        error: {
          kind: 'stateLocked',
          status: 422,
          errors: [
            { scope: 'field', field: 'plannedQty', code: 'RANGE', message: '범위를 벗어납니다' },
            { scope: 'screen', code: 'STATE_LOCKED', message: '확정된 뒤에는 고칠 수 없습니다' },
          ],
        },
      }),
    ]);

    render();

    await userEvent.click(await screen.findByRole('button', { name: '상세 보기' }));

    const details = screen.getByRole('group', { name: '상세' });

    expect(valueOf(details, '오류 코드')).toBe('STATE_LOCKED');
    expect(within(details).queryByText('오류 항목')).toBeNull();
    expect(valueOf(details, '오류 내용')).toContain('확정된 뒤에는 고칠 수 없습니다');
  });

  it('서버가 아니라 화면이 만든 오류는 상태를 비운다', async () => {
    seed([
      record({
        error: {
          kind: 'validation',
          errors: [{ scope: 'screen', code: 'STALE_TOKEN', message: '다시 불러오세요' }],
        },
      }),
    ]);

    render();

    await userEvent.click(await screen.findByRole('button', { name: '상세 보기' }));

    const details = screen.getByRole('group', { name: '상세' });

    expect(valueOf(details, '응답 코드')).toBe('없음');
    expect(valueOf(details, '오류 코드')).toBe('STALE_TOKEN');
  });

  it('서버가 준 문구가 비어 있으면 없다고 적는다', async () => {
    seed([record({ error: { kind: 'conflict', cause: 'user', message: '' } })]);

    render();

    await userEvent.click(await screen.findByRole('button', { name: '상세 보기' }));

    const details = screen.getByRole('group', { name: '상세' });

    expect(valueOf(details, '오류 내용')).toBe('없음');
  });

  it('오류 응답의 문구가 비어 있어도 없다고 적는다', async () => {
    seed([record({ error: { kind: 'http', status: 401, message: '' } })]);

    render();

    await userEvent.click(await screen.findByRole('button', { name: '상세 보기' }));

    const details = screen.getByRole('group', { name: '상세' });

    expect(valueOf(details, '응답 코드')).toBe('401');
    expect(valueOf(details, '오류 내용')).toBe('없음');
    expect(screen.getByText(/전송했지만 등록되지 않았습니다/)).toBeInTheDocument();
  });

  it('문구가 빈 항목만 오면 갈래별 문구로 대신한다', async () => {
    seed([
      record({
        error: {
          kind: 'validation',
          errors: [
            { scope: 'field', field: 'a', code: 'required', message: '' },
            { scope: 'field', field: 'b', code: 'required', message: '' },
          ],
        },
      }),
    ]);

    render();

    expect(await screen.findByText('입력한 내용에 오류가 있습니다.')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: '상세 보기' }));

    expect(valueOf(screen.getByRole('group', { name: '상세' }), '오류 내용')).toBe('없음');
  });

  it('잠긴 상태의 문구가 전부 비어도 갈래별 문구로 대신한다', async () => {
    seed([
      record({
        error: {
          kind: 'stateLocked',
          errors: [
            { scope: 'field', field: 'a', code: 'locked', message: '' },
            { scope: 'field', field: 'b', code: 'locked', message: '' },
          ],
        },
      }),
    ]);

    render();

    expect(await screen.findByText('현재 상태에서는 처리할 수 없습니다.')).toBeInTheDocument();
  });

  it('오류 코드가 빈 문자열이면 없다고 적는다', async () => {
    seed([record({ error: { kind: 'http', status: 500, code: '', message: '멈췄습니다' } })]);

    render();

    await userEvent.click(await screen.findByRole('button', { name: '상세 보기' }));

    expect(valueOf(screen.getByRole('group', { name: '상세' }), '오류 코드')).toBe('없음');
  });

  it('앞 기록에 딸린 건은 없는 응답 코드를 지어 내지 않는다', async () => {
    seed([record({ cascaded: true, error: { kind: 'http', status: 0 } })]);

    render();

    await userEvent.click(await screen.findByRole('button', { name: '상세 보기' }));

    expect(valueOf(screen.getByRole('group', { name: '상세' }), '응답 코드')).toBe('없음');
  });

  it('상세는 한 번에 하나만 펴진다', async () => {
    seed([failed(), record({ entry: { ...record().entry, id: 'e-2', label: '고장 사진' } })]);

    render();

    const open = await screen.findAllByRole('button', { name: '상세 보기' });

    await userEvent.click(open[0]!);
    expect(screen.getAllByRole('group', { name: '상세' })).toHaveLength(1);

    await userEvent.click(screen.getByRole('button', { name: '상세 보기' }));

    expect(screen.getAllByRole('group', { name: '상세' })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: '상세 닫기' })).toHaveLength(1);
  });
});

describe('전송 실패한 기록 — 적치 판정 문구(피처 009)', () => {
  const putaway = (code: string, message: string, status = 400): RejectedRecord =>
    record({
      entry: {
        id: 'p-1',
        label: '적치 완료',
        summary: 'RM-LOT-0103 → WH01-C01-02',
        idempotencyKey: 'key-p1',
        method: 'POST',
        path: '/logistics/putaway-pending-lots/43:putaway',
        body: {},
        occurredAt: '2026-11-18T02:42:00.000Z',
        confirmation: 'pending',
      },
      error: {
        kind: 'validation',
        status,
        errors: [{ scope: 'field', field: 'locationId', code, message }],
      },
    });

  it('US2-9 RESTRICTED_LOCATION 은 「이 위치는 지정 품목만 받습니다」와 다시 적치하라는 안내', async () => {
    seed([putaway('RESTRICTED_LOCATION', '이 위치는 지정 품목만 받습니다.')]);

    render();

    expect(
      await screen.findByText(messages.putaway.direct.verdict.RESTRICTED_LOCATION),
    ).toBeInTheDocument();
    expect(screen.getByText('RM-LOT-0103 → WH01-C01-02')).toBeInTheDocument();
    expect(screen.getByText(messages.putaway.direct.rejectedHint)).toBeInTheDocument();
    expect(screen.queryByText('이 위치는 지정 품목만 받습니다.')).not.toBeInTheDocument();
  });

  it('FR-030 다른 단말이 먼저 적치했으면(409 ALREADY_PUT_AWAY) 「이미 적치됨」과 그 자리', async () => {
    seed([
      putaway(
        'ALREADY_PUT_AWAY',
        '이미 적치된 LOT 입니다. (원자재창고 › A구역 › 랙 01 › 3단)',
        409,
      ),
    ]);

    render();

    expect(
      await screen.findByText(messages.putaway.direct.reason.ALREADY_PUT_AWAY),
    ).toBeInTheDocument();
    expect(screen.getByText('원자재창고 › A구역 › 랙 01 › 3단')).toBeInTheDocument();
    expect(screen.queryByText(messages.putaway.direct.rejectedHint)).not.toBeInTheDocument();
  });

  it('FR-017b·T054 지시 적치 완료가 LOCATION_ITEM_RESTRICTED 로 거절되면 같은 판정 문구', async () => {
    seed([
      record({
        entry: {
          ...putaway('X', 'x').entry,
          path: '/logistics/putaway-tasks/90:complete',
        },
        error: {
          kind: 'validation',
          status: 400,
          errors: [
            {
              scope: 'field',
              field: 'actualLocationId',
              code: 'LOCATION_ITEM_RESTRICTED',
              message: '이 위치는 지정 품목만 받습니다.',
            },
          ],
        },
      }),
    ]);

    render();

    expect(
      await screen.findByText(messages.putaway.direct.verdict.RESTRICTED_LOCATION),
    ).toBeInTheDocument();
  });

  it('FR-017b·T058 제품 입고(goods-receipts)가 LOCATION_ITEM_RESTRICTED 로 거절되면 같은 판정 문구', async () => {
    seed([
      record({
        entry: { ...putaway('X', 'x').entry, path: '/logistics/goods-receipts' },
        error: {
          kind: 'validation',
          status: 400,
          errors: [
            {
              scope: 'screen',
              code: 'LOCATION_ITEM_RESTRICTED',
              message: '이 위치는 지정 품목만 받습니다.',
            },
          ],
        },
      }),
    ]);

    render();

    expect(
      await screen.findByText(messages.putaway.direct.verdict.RESTRICTED_LOCATION),
    ).toBeInTheDocument();
  });

  it('적치 기록이 아니면 지금처럼 서버 사유를 보인다', async () => {
    seed([
      record({
        error: {
          kind: 'validation',
          errors: [
            {
              scope: 'field',
              field: 'x',
              code: 'RESTRICTED_LOCATION',
              message: '증상을 입력해 주세요',
            },
          ],
        },
      }),
    ]);

    render();

    expect(await screen.findByText('증상을 입력해 주세요')).toBeInTheDocument();
    expect(
      screen.queryByText(messages.putaway.direct.verdict.RESTRICTED_LOCATION),
    ).not.toBeInTheDocument();
  });
});
