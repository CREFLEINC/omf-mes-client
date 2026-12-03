import { messages } from '@omf-mes/i18n';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { renderWithProviders } from '../../../test/api-harness';
import { plantToday } from '../../../patterns/plant-time';
import { addDays } from '../../plant-working-days/working-days';
import { releaseBlocksOf, type ReleaseAttempt } from '../release-runner';
import type { OrderWorkOrder } from './queries';
import {
  RELEASE_BLOCK_LINKS,
  ReleaseStep,
  toReleaseFailures,
  unsourcedNotices,
  type IssueDates,
  type ReleaseLine,
} from './release-step';

const t = messages.erpWorkOrderFlow.process.release;
const pw = t.productionWarehouse;
const c = t.checks;

/** 배포 확인 단계(피처 003 · tasks T053). W/O · 품목은 합성 값이다. */

const workOrder = (id: number): OrderWorkOrder => ({
  workOrderId: id,
  workOrderNo: `SYN-WO-${String(id)}`,
  productionPlanId: 1,
  operationName: '합성 조립',
  orderQty: 100,
  uomId: 1,
  itemId: 11,
  statusCode: 'CONFIRMED',
  priorityNo: 1,
});

const line = (id: number): ReleaseLine => ({
  workOrder: workOrder(id),
  lotSizeText: '50',
  lotSize: 50,
  lotCount: 2,
  error: null,
  touched: false,
});

const attempt = (overrides: Partial<ReleaseAttempt>): ReleaseAttempt => ({
  workOrderId: 1,
  workOrderNo: 'SYN-WO-1',
  status: 'failed',
  reason: '서버 문구',
  ...overrides,
});

const renderStep = (props: Partial<Parameters<typeof ReleaseStep>[0]> = {}) =>
  renderWithProviders(
    <ReleaseStep
      lines={[line(1), line(2)]}
      uomLabelOf={() => 'EA'}
      failures={[]}
      revealErrors={false}
      onLotSizeChange={() => undefined}
      {...props}
    />,
  );

describe('배포 확인 단계 — 생산 창고 공장', () => {
  it('US2-5 400 출고 요청 기준정보 사유 2종을 W/O 마다 문구와 새 탭 바로가기로 보인다', () => {
    const blocks = releaseBlocksOf({
      kind: 'validation',
      errors: [
        { scope: 'screen', code: 'PRODUCTION_WAREHOUSE_MISSING', message: 'b' },
        { scope: 'screen', code: 'PRODUCTION_FLOOR_LOCATION_MISSING', message: 'c' },
        { scope: 'screen', code: 'OTHER', message: 'd' },
      ],
    });
    expect(blocks).toEqual(['PRODUCTION_WAREHOUSE_MISSING', 'PRODUCTION_FLOOR_LOCATION_MISSING']);

    const failures = toReleaseFailures([attempt({ blocks })], t.failed);
    renderStep({ failures });

    expect(screen.getByText(pw.blockedTitle)).toBeInTheDocument();
    expect(
      screen.getByText(t.failed('SYN-WO-1', pw.blocks.PRODUCTION_WAREHOUSE_MISSING ?? '')),
    ).toBeInTheDocument();
    const link = screen.getByRole('link', { name: pw.blockLinks.PRODUCTION_WAREHOUSE_MISSING });
    expect(link).toHaveAttribute('href', RELEASE_BLOCK_LINKS.PRODUCTION_WAREHOUSE_MISSING);
    expect(link).toHaveAttribute('target', '_blank');
    expect(screen.getAllByRole('link')).toHaveLength(2);
  });

  it('고른 작업지시를 다시 누르면 상세가 풀리고 첫 작업지시를 저절로 다시 고르지 않는다', async () => {
    const user = userEvent.setup();
    const onSelectedWorkOrderChange = vi.fn();
    renderStep({ onSelectedWorkOrderChange });

    const detail = screen.getByRole('region', { name: '선택 작업지시 배포 상세' });
    /* 작업지시 번호는 보통 글자다(#360) — 고른 줄을 다시 눌러 푼다. */
    expect(screen.queryByRole('button', { name: /SYN-WO-1/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('row', { name: 'SYN-WO-1 배포 상세' }));
    expect(onSelectedWorkOrderChange).toHaveBeenLastCalledWith(null);
    expect(within(detail).getByText(t.selectPrompt)).toBeInTheDocument();
    expect(within(detail).queryByText('SYN-WO-1')).not.toBeInTheDocument();
    /* 전체 배포 반영 사항은 고른 작업지시와 상관없이 남는다. */
    expect(screen.getByText(t.effects.materials)).toBeInTheDocument();
    expect(screen.getByRole('row', { name: 'SYN-WO-1 배포 상세' })).not.toHaveAttribute(
      'aria-selected',
      'true',
    );

    await user.click(screen.getByRole('row', { name: 'SYN-WO-2 배포 상세' }));
    expect(onSelectedWorkOrderChange).toHaveBeenLastCalledWith(2);
    expect(within(detail).queryByText(t.selectPrompt)).not.toBeInTheDocument();
    expect(screen.getByRole('row', { name: 'SYN-WO-2 배포 상세' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('배포 작업지시 표는 작업지시 번호 대신 행 번호 · 작업일 · 교대 · 설비 · 금형 열을 둔다(사용자 지시 2026-12-03)', () => {
    renderStep();
    const table = within(screen.getByRole('region', { name: '배포 작업지시' }));
    const headers = table.getAllByRole('columnheader').map((cell) => cell.textContent);
    /* 첫 열은 행 번호, 공정 뒤에 교대, 수량은 금형 바로 뒤(사용자 지시 2026-12-03). */
    expect(headers.slice(0, 7)).toEqual(['No', '작업일', '공정', '교대', '설비', '금형', '수량']);
    const first = table.getByRole('row', { name: 'SYN-WO-1 배포 상세' });
    expect(within(first).getAllByRole('cell')[0]).toHaveTextContent('1');
    expect(headers).not.toContain('작업지시 번호');
    /* 번호는 오른쪽 상세 제목 · 줄 이름으로 남는다. */
    expect(table.getByRole('row', { name: 'SYN-WO-1 배포 상세' })).toBeVisible();
    expect(
      within(screen.getByRole('region', { name: '선택 작업지시 배포 상세' })).getByText('SYN-WO-1'),
    ).toBeVisible();
  });

  /* 작업일 머리 정렬(사용자 지시 2026-12-03) — 처음은 오름차순, 누르면 내림차순. 행 번호는 보이는 차례. */
  it('배포 작업지시는 작업일 오름차순으로 열고, 머리를 누르면 내림차순이다', async () => {
    const user = userEvent.setup();
    const dated = (id: number, planId: number): ReleaseLine => ({
      ...line(id),
      workOrder: { ...workOrder(id), productionPlanId: planId },
    });
    const dates: Record<number, string> = { 11: '2026-12-05', 12: '2026-12-03', 13: '2026-12-04' };
    renderStep({
      lines: [dated(1, 11), dated(2, 12), dated(3, 13)],
      planDateOf: (planId) => dates[planId] ?? null,
    });
    const table = within(screen.getByRole('region', { name: '배포 작업지시' }));
    const shown = () =>
      table.getAllByRole('row', { name: /배포 상세$/ }).map((row) =>
        within(row)
          .getAllByRole('cell')
          .slice(0, 2)
          .map((cell) => cell.textContent)
          .join(' '),
      );
    /* 처음은 작업일 오름차순(사용자 지시 2026-12-03). */
    expect(shown()).toEqual(['1 12-03', '2 12-04', '3 12-05']);
    await user.click(table.getByRole('button', { name: /작업일/ }));
    expect(shown()).toEqual(['1 12-05', '2 12-04', '3 12-03']);
  });

  it('그 밖의 실패는 지금처럼 서버 문구 한 줄이고 바로가기가 없다', () => {
    renderStep({ failures: toReleaseFailures([attempt({})], t.failed) });

    expect(screen.getByText(t.failed('SYN-WO-1', '서버 문구'))).toBeInTheDocument();
    expect(screen.queryByText(pw.blockedTitle)).not.toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('US2-4 생산일 · 출고 작업일은 「생산계획」 줄에 보이고 반영 사항은 「자재 출고일 MM-DD 외 N일」, 규칙 문장은 ⓘ', async () => {
    const user = userEvent.setup();
    const later = addDays(plantToday(), 10);
    const latest = addDays(plantToday(), 12);
    const issueDates = new Map<number, IssueDates>([
      [1, { productionDate: addDays(later, 1), issueWorkDate: later, undetermined: false }],
      [2, { productionDate: addDays(latest, 1), issueWorkDate: latest, undetermined: false }],
    ]);
    renderStep({ issueDates });

    /* 처음부터 펼친 줄에 자재 출고일 · 생산일 칸이 나오고, 접으면 줄 요약에 자재 출고일이 보인다. */
    const plan = screen.getByRole('button', { name: new RegExp(c.plan) });
    expect(plan).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('rowheader', { name: pw.issueWorkDate })).toBeInTheDocument();
    expect(screen.getByRole('rowheader', { name: pw.productionDate })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: addDays(later, 1) })).toBeInTheDocument();
    await user.click(plan);
    expect(plan).toHaveTextContent(`${pw.issueWorkDate} ${later.slice(5)}`);

    const effects = within(
      screen.getByRole('region', { name: messages.screenPatterns.effectList.title(t.task) }),
    );
    const dates = pw.dates(later.slice(5), 1);
    expect(effects.getByText(pw.cells.materialsAt(dates))).toBeInTheDocument();
    /* G2 — 두 문장이 마침표 없이 붙지 않는다. 문장은 칸 이름 옆 ⓘ 가 보인다. */
    expect(pw.materialsLine(dates)).toMatch(/외 1일\. 생산 창고별로 나눕니다\./);
    expect(effects.getByRole('button', { name: pw.materialsLine(dates) })).toBeInTheDocument();
    expect(effects.getByRole('button', { name: pw.pickingLine })).toBeInTheDocument();
    expect(effects.queryByText(t.effects.materialsValue)).not.toBeInTheDocument();
  });

  it('출고 작업일이 모두 오늘 이하면 「바로 출고」 효과 문구', () => {
    const past = addDays(plantToday(), -1);
    renderStep({
      issueDates: new Map([
        [1, { productionDate: plantToday(), issueWorkDate: past, undetermined: false }],
        [2, { productionDate: plantToday(), issueWorkDate: past, undetermined: false }],
      ]),
    });

    expect(screen.getByText(pw.cells.materialsNow)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: pw.materialsNow(past.slice(5)) }),
    ).toBeInTheDocument();
    expect(screen.getByText(pw.cells.pickingNow)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: pw.pickingNow })).toBeInTheDocument();
  });

  it('생산 창고가 없는 공장(issueDates 없음)은 「출고 요청 · 발행」, 「피킹 지시 · 투입 자재가 있을 때」', () => {
    renderStep();

    const effects = within(
      screen.getByRole('region', { name: messages.screenPatterns.effectList.title(t.task) }),
    );
    expect(effects.getByText(t.effects.materials)).toBeInTheDocument();
    expect(effects.getByText(t.effects.materialsValue)).toBeInTheDocument();
    expect(effects.getByText(t.effects.pickingValue)).toBeInTheDocument();
    expect(`${t.effects.materials} ${t.effects.materialsValue}`).toBe('출고 요청 발행');
    /* 풀어 쓴 규칙이 없으니 ⓘ 도 없다. */
    expect(effects.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByText(pw.productionDate)).not.toBeInTheDocument();
  });

  it('US2-9 배포 결과의 「재고 있는 생산 창고 없음」 자재를 W/O 마다 한 줄로 안내한다(막힘 아님)', () => {
    const lines = unsourcedNotices([
      attempt({
        status: 'released',
        reason: null,
        unsourced: [
          {
            itemId: 1,
            itemCode: 'SYN-IT-1',
            itemName: '합성 도료',
            shortageQty: 20,
            uomCode: 'KG',
          },
        ],
      }),
      attempt({ workOrderId: 2, workOrderNo: 'SYN-WO-2', status: 'released', reason: null }),
    ]);

    expect(lines).toEqual([
      pw.unsourced('SYN-WO-1', 1, pw.unsourcedItem('SYN-IT-1', '합성 도료', '20', 'KG')),
    ]);
  });

  it('계획 시작일이 없는 W/O 는 오늘로 보고 바로 배포한다(빈 문구를 내지 않는다)', () => {
    renderStep({
      issueDates: new Map([
        [1, { productionDate: null, issueWorkDate: plantToday(), undetermined: false }],
        [2, { productionDate: null, issueWorkDate: plantToday(), undetermined: false }],
      ]),
    });

    expect(
      screen.getByRole('button', { name: pw.materialsNow(plantToday().slice(5)) }),
    ).toBeInTheDocument();
  });

  it('근무일 정책을 못 읽으면 출고 작업일을 「배포 때 정함」으로 두고 날짜를 지어내지 않는다', async () => {
    const user = userEvent.setup();
    renderStep({
      issueDates: new Map([
        [1, { productionDate: '2026-11-23', issueWorkDate: null, undetermined: true }],
        [2, { productionDate: '2026-11-24', issueWorkDate: null, undetermined: true }],
      ]),
    });

    expect(screen.getByText(pw.cells.materialsUndetermined)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: pw.materialsUndetermined })).toBeInTheDocument();
    const plan = screen.getByRole('button', { name: new RegExp(c.plan) });
    expect(screen.getByRole('cell', { name: pw.decidedAtRelease })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '2026-11-23' })).toBeInTheDocument();
    await user.click(plan);
    expect(plan).toHaveTextContent(`${pw.issueWorkDate} ${pw.decidedAtRelease}`);
  });
});
