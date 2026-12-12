import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ChannelPane } from './channel-pane';
import { channelItems, makeChannel, makeEquipment } from './fixtures';
import type { ChannelFilters } from './types';

const t = messages.collectionChannel;

const equipment = makeEquipment(3001, 'EQ-101', '가상 성형기 1호');

const filters = (overrides: Partial<ChannelFilters> = {}): ChannelFilters => ({
  includeInactive: false,
  unmappedOnly: false,
  ...overrides,
});

const renderPane = (props: Partial<Parameters<typeof ChannelPane>[0]> = {}) =>
  render(
    <ChannelPane
      equipment={equipment}
      channels={channelItems}
      isLoading={false}
      filters={filters()}
      onChangeFilters={() => undefined}
      limitNote={null}
      onAdd={() => undefined}
      onEdit={() => undefined}
      canImport
      onImport={() => undefined}
      onChangeActivation={() => undefined}
      loadError={null}
      {...props}
    />,
  );

describe('채널 페인 — 요약이 서는 조건', () => {
  it('받은 목록이 있으면 미매핑 건수를 말한다', () => {
    renderPane();

    expect(screen.getByText(t.channels.unmappedSummary(2))).toBeInTheDocument();
  });

  it('조회가 실패한 자리에는 앞서 받은 목록의 요약을 남기지 않는다', () => {
    renderPane({ loadError: <p>불러오지 못했습니다</p> });

    expect(screen.queryByText(t.channels.unmappedSummaryTitle)).not.toBeInTheDocument();
    expect(screen.getByText('불러오지 못했습니다')).toBeInTheDocument();
  });

  it('불러오는 중에는 요약이 서지 않는다', () => {
    renderPane({ channels: [], isLoading: true });

    expect(screen.queryByText(t.channels.unmappedSummaryTitle)).not.toBeInTheDocument();
    expect(screen.getByRole('status', { name: t.channels.loading })).toBeInTheDocument();
  });

  it('목록이 잘렸다는 안내를 표 위에 세운다', () => {
    renderPane({ limitNote: t.channels.mayHaveMore(200) });

    expect(screen.getByText(t.channels.mayHaveMore(200))).toBeInTheDocument();
  });
});

describe('채널 페인 — 값이 없는 칸', () => {
  it('신호 이름이 빈 문자열로 와도 기록 없음이라 적는다', () => {
    renderPane({
      channels: [makeChannel(7001, 'CYCLE_TIME', { signalName: '', unitCode: 'SEC' })],
    });

    expect(screen.getByText(t.fields.notRecorded)).toBeInTheDocument();
  });
});

describe('조건 열', () => {
  const scoped = [
    makeChannel(7101, 'DIM_A', { signalName: '외경 A', itemId: 21, itemCode: 'ITM-201' }),
    makeChannel(7102, 'DIM_A', { signalName: '두께', processId: 31, processCode: 'PRC-301' }),
    makeChannel(7103, 'DIM_A', { signalName: '기본' }),
    makeChannel(7104, 'DIM_A', {
      signalName: '외경 A · 프레스',
      itemId: 22,
      itemCode: 'ITM-202',
      processId: 32,
      processCode: 'PRC-302',
    }),
  ];

  it('표의 열로 선다', () => {
    renderPane({ channels: scoped });

    expect(screen.getByRole('columnheader', { name: t.scope.columnHeader })).toBeInTheDocument();
  });

  it('축마다 무엇으로 맞았는지 적는다', () => {
    renderPane({ channels: scoped });

    expect(screen.getByText(t.scope.entry(t.scope.item, 'ITM-201'))).toBeInTheDocument();
    expect(screen.getByText(t.scope.entry(t.scope.process, 'PRC-301'))).toBeInTheDocument();
  });

  it('두 축이 걸리면 둘 다 세운다', () => {
    renderPane({ channels: scoped });

    expect(
      screen.getByText(
        `${t.scope.entry(t.scope.item, 'ITM-202')}${t.scope.join}${t.scope.entry(t.scope.process, 'PRC-302')}`,
      ),
    ).toBeInTheDocument();
  });

  it('조건이 없는 줄은 빈 칸이 아니라 「전체」다', () => {
    renderPane({ channels: scoped });

    expect(screen.getByText(t.scope.all)).toBeInTheDocument();
  });
});

describe('이어 둔 뒤의 사태', () => {
  const named = makeChannel(7201, 'CYCLE_TIME', {
    signalName: '사이클 타임',
    unitCode: 'SEC',
    inspectionItemId: 5001,
    inspectionItemCode: 'CYCLE',
    inspectionItemName: '사이클타임',
    inspectionItemUnitCode: 'SEC',
    inspectionItemIsCurrentRevision: true,
  });
  const stale = makeChannel(7202, 'DIM_A', {
    signalName: '외경 A',
    unitCode: 'MM',
    inspectionItemId: 5002,
    inspectionItemCode: 'DIM',
    inspectionItemName: '외경',
    inspectionItemUnitCode: 'MM',
    inspectionItemIsCurrentRevision: false,
    inspectionPlanVersion: 2,
  });
  const mismatched = makeChannel(7203, 'BARREL_TEMP', {
    signalName: '배럴 온도',
    unitCode: 'CEL',
    inspectionItemId: 5003,
    inspectionItemCode: 'TEMP',
    inspectionItemName: '배럴온도',
    inspectionItemUnitCode: 'FAH',
    inspectionItemIsCurrentRevision: true,
  });

  it('무엇에 이었는지 이름으로 말한다', () => {
    renderPane({ channels: [named] });

    expect(screen.getByText(t.mapping.itemLabel('CYCLE', '사이클타임'))).toBeInTheDocument();
  });

  it('이름이 오면 그 안내를 세우지 않는다', () => {
    renderPane({ channels: [named] });

    expect(screen.queryByText(t.mapping.nameUnavailable)).not.toBeInTheDocument();
  });

  it('이름이 오지 않은 줄이 있으면 그 사실을 말한다', () => {
    renderPane({ channels: [makeChannel(7204, 'NO_NAME', { inspectionItemId: 5004 })] });

    expect(screen.getByText(t.mapping.nameUnavailable)).toBeInTheDocument();
  });

  it('옛 Rev 줄에 표식이 붙고 어느 판인지 말한다', () => {
    renderPane({ channels: [stale] });

    expect(screen.getByText(t.warnings.staleRevisionChip)).toBeInTheDocument();
    expect(screen.getByTitle(t.warnings.staleRevisionRow(2))).toBeInTheDocument();
  });

  it('단위가 어긋난 줄에 표식이 붙고 두 단위를 말한다', () => {
    renderPane({ channels: [mismatched] });

    expect(screen.getByText(t.warnings.unitMismatchChip)).toBeInTheDocument();
    expect(screen.getByTitle(t.warnings.unitMismatchRow('CEL', 'FAH'))).toBeInTheDocument();
  });

  it('멀쩡한 줄에는 표식이 붙지 않는다', () => {
    renderPane({ channels: [named] });

    expect(screen.queryByText(t.warnings.staleRevisionChip)).not.toBeInTheDocument();
    expect(screen.queryByText(t.warnings.unitMismatchChip)).not.toBeInTheDocument();
  });

  it('표 위에 갈래별로 몇 건인지 세운다', () => {
    renderPane({ channels: [named, stale, mismatched] });

    expect(screen.getByText(t.warnings.summaryTitle)).toBeInTheDocument();
    expect(screen.getByText(t.warnings.staleRevision(1))).toBeInTheDocument();
    expect(screen.getByText(t.warnings.unitMismatch(1))).toBeInTheDocument();
  });

  it('조건을 걸어도 요약은 받은 것을 말한다', () => {
    renderPane({ channels: [stale, mismatched], filters: filters({ unmappedOnly: true }) });

    expect(screen.getByText(t.warnings.staleRevision(1))).toBeInTheDocument();
    expect(screen.getByText(t.warnings.unitMismatch(1))).toBeInTheDocument();
  });

  it('짚을 것이 없으면 요약이 서지 않는다', () => {
    renderPane({ channels: [named] });

    expect(screen.queryByText(t.warnings.summaryTitle)).not.toBeInTheDocument();
  });

  it('조회가 실패한 자리에는 요약을 남기지 않는다', () => {
    renderPane({ channels: [stale], loadError: <p>불러오지 못했습니다</p> });

    expect(screen.queryByText(t.warnings.summaryTitle)).not.toBeInTheDocument();
  });
});

describe('채널 줄 고르기', () => {
  it('줄 어디를 눌러도 그 채널의 수정 창을 열고 사용 단추는 줄을 고르지 않는다', async () => {
    const user = userEvent.setup();
    const onEdit = vi.fn();
    const onChangeActivation = vi.fn();
    renderPane({ onEdit, onChangeActivation });

    await user.click(screen.getByText('배럴 온도'));
    expect(onEdit).toHaveBeenCalledWith(channelItems[2]);

    await user.click(
      screen.getByRole('button', {
        name: t.activation.deactivateLabel('CYCLE_TIME'),
      }),
    );
    expect(onChangeActivation).toHaveBeenCalledWith(channelItems[0]);
    expect(onEdit).toHaveBeenCalledOnce();
  });
});
