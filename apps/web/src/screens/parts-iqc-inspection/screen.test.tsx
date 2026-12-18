import { dragInspectionCells } from '../../test/inspection-grid-pointer';
import { useState } from 'react';
import { emptyForm, withMeasurementEdits } from './form-state';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { plantsInScope } from '../../patterns/oa-access';
import { MeasurementTable, specLines } from './measurement-table';
import { plantTodayRange } from './today';

const scoped = vi.hoisted(() => ({ value: { status: 'checking' } as unknown, access: 'checking' }));

vi.mock('../../patterns/oa-access', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../patterns/oa-access')>()),
  useScopedPlants: () => scoped.value,
  useOaAccess: () => scoped.access,
}));
vi.mock('../iqc-inspection/screen', () => ({ IqcInspectionScreen: () => <p>OA 화면</p> }));
vi.mock('./screen', () => ({
  PartsIqcInspectionScreen: ({ plants }: { plants: { plantCode: string }[] }) => (
    <p>부품 화면 {plants.map((p) => p.plantCode).join(',')}</p>
  ),
}));

const { IqcInspectionRoute } = await import('./iqc-route');

const PL11 = { plantId: 1, plantCode: 'PL11', plantName: '부품' };
const PL13 = { plantId: 2, plantCode: 'PL13', plantName: 'OA' };

describe('IQC 탭 — 사용자 설정의 공장으로 화면을 고른다 (omf-all-around#211)', () => {
  beforeEach(() => {
    scoped.value = { status: 'checking' };
    scoped.access = 'checking';
  });

  it('부품 공장만 있으면 부품 화면이다', () => {
    scoped.value = { status: 'ready', oa: [], parts: [PL11] };
    scoped.access = 'not-oa';
    render(<IqcInspectionRoute />);
    expect(screen.getByText('부품 화면 PL11')).toBeInTheDocument();
  });

  it('⭐ 범위에 OA 공장이 있으면 OA 화면이다 — 전환 단추를 두지 않는다', () => {
    scoped.value = { status: 'ready', oa: [PL13], parts: [PL11] };
    scoped.access = 'oa';
    render(<IqcInspectionRoute />);
    expect(screen.getByText('OA 화면')).toBeInTheDocument();
    expect(screen.queryByText(/부품 화면/)).toBeNull();
  });

  it('판단할 근거가 없으면 지금의 OA 화면이다', () => {
    scoped.value = { status: 'unknown' };
    scoped.access = 'unknown';
    render(<IqcInspectionRoute />);
    expect(screen.getByText('OA 화면')).toBeInTheDocument();
  });
});

describe('계정 범위의 공장', () => {
  const plants = [
    { plantId: 1, plantCode: 'PL11', businessUnitId: 1 },
    { plantId: 2, plantCode: 'PL13', businessUnitId: 1 },
    { plantId: 3, plantCode: 'KR01', businessUnitId: 2 },
  ];

  it('공장을 지정한 범위는 그 공장, 사업부만 있는 범위는 그 사업부의 모든 공장이다', () => {
    expect(
      plantsInScope([{ businessUnitId: 1, plantId: 1 }], plants).map((p) => p.plantCode),
    ).toEqual(['PL11']);
    expect(plantsInScope([{ businessUnitId: 1 }], plants).map((p) => p.plantCode)).toEqual([
      'PL11',
      'PL13',
    ]);
  });
});

describe('치수 측정 표', () => {
  const item = (over: Record<string, unknown>) =>
    ({
      inspectionItemSpecId: 11,
      inspectionPlanVersionId: 1,
      sequenceNo: 1,
      inspectionItemCode: 'DIM-01',
      inspectionItemName: 'Kích thước ① 6.76±0.10',
      dataTypeCode: 'NUMERIC',
      measurementCount: 3,
      requiredFlag: true,
      automaticJudgment: true,
      targetValue: 6.76,
      lowerLimit: 6.66,
      upperLimit: 6.86,
      acceptanceNumber: 0,
      ...over,
    }) as never;

  it('규격은 「목표 ±공차」와 범위 두 줄 — 공차가 다르면 「+a/-b」', () => {
    expect(specLines(item({}))).toEqual(['6.76 ±0.1', '6.66 ~ 6.86']);
    expect(specLines(item({ targetValue: 19, lowerLimit: 19, upperLimit: 19.5 }))).toEqual([
      '19 +0.5/-0',
      '19 ~ 19.5',
    ]);
  });

  it('⭐ 한 표에 n1~nN 열(가장 많이 재는 항목의 시료 수), 항목마다 자기 시료 수까지만 칸이 열리고 벗어난 값은 표시된다', () => {
    render(
      <MeasurementTable
        items={[item({}), item({ inspectionItemSpecId: 12, sequenceNo: 2, measurementCount: 5 })]}
        values={{ 11: ['6.7', '6.9', '6.7'] }}
        versionAcceptance={0}
        judgments={{}}
        disabled={false}
        onChange={() => undefined}
        onJudge={() => undefined}
      />,
    );
    expect(screen.queryByRole('tab')).toBeNull();
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual([
      'No.',
      '검사 내용',
      '규격',
      '범위',
      'n1',
      'n2',
      'n3',
      'n4',
      'n5',
      '판정',
    ]);
    expect(screen.getByRole('textbox', { name: '항목 1 n2 측정값' })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    const [first] = screen.getAllByRole('row').slice(1);
    expect(within(first as HTMLElement).queryByText('자동')).toBeNull();
    expect(within(first as HTMLElement).getByText('불합격')).toBeInTheDocument();
    expect(within(first as HTMLElement).getByText('Kích thước ① 6.76±0.10')).toBeInTheDocument();
    expect(screen.getByText('1/2 항목')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: '항목 1 n4 측정값' })).toBeNull();
    expect(screen.getByRole('textbox', { name: '항목 2 n4 측정값' })).toBeInTheDocument();
  });

  it('자동 판정이 꺼진 항목은 판정 칸에 OK/NG 를 두고, 고른 판정을 보인다(#247)', async () => {
    const onJudge = vi.fn();
    render(
      <MeasurementTable
        items={[item({ automaticJudgment: false })]}
        values={{ 11: ['6.9', '6.9', '6.9'] }}
        versionAcceptance={0}
        judgments={{ 11: 'ACCEPTED' }}
        disabled={false}
        onChange={() => undefined}
        onJudge={onJudge}
      />,
    );
    const group = screen.getByRole('group', { name: 'Kích thước ① 6.76±0.10' });
    expect(within(group).getByRole('button', { name: 'OK' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.queryByText('자동')).toBeNull();
    await userEvent.click(within(group).getByRole('button', { name: 'NG' }));
    expect(onJudge).toHaveBeenCalledWith(11, 'REJECTED');
  });

  it('Enter 는 현재 열과 관계없이 다음 행의 첫 입력칸으로 가고 마지막 행에서는 머문다', async () => {
    const user = userEvent.setup();
    render(
      <MeasurementTable
        items={[item({}), item({ inspectionItemSpecId: 12, sequenceNo: 2 })]}
        values={{}}
        versionAcceptance={0}
        judgments={{}}
        disabled={false}
        onChange={() => undefined}
        onJudge={() => undefined}
      />,
    );
    await user.click(screen.getByRole('textbox', { name: '항목 1 n2 측정값' }));
    await user.keyboard('{Enter}');
    expect(screen.getByRole('textbox', { name: '항목 2 n1 측정값' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('textbox', { name: '항목 2 n1 측정값' })).toHaveFocus();
  });

  it('⭐ 방향키로 칸을 옮긴다 — ↑↓ 같은 시료, ←→ 같은 줄, 시료 칸이 없는 줄은 건너뛰고 텍스트 항목 줄은 들어간다(2026-12-11)', async () => {
    const user = userEvent.setup();
    render(
      <MeasurementTable
        items={[
          item({}),
          item({ inspectionItemSpecId: 12, sequenceNo: 2, measurementCount: 1 }),
          item({ inspectionItemSpecId: 13, sequenceNo: 3 }),
        ]}
        values={{ 11: ['6.7', '', ''] }}
        versionAcceptance={0}
        judgments={{}}
        disabled={false}
        onChange={() => undefined}
        onJudge={() => undefined}
        checkItems={[
          item({
            inspectionItemSpecId: 21,
            sequenceNo: 4,
            dataTypeCode: 'TEXT',
            inspectionItemName: '외관',
          }),
        ]}
        texts={{}}
        onText={() => undefined}
      />,
    );
    const cell = (row: number, n: number) =>
      screen.getByRole('textbox', { name: `항목 ${String(row)} n${String(n)} 측정값` });
    await user.click(cell(1, 1));
    await user.keyboard('{ArrowRight}');
    expect(cell(1, 2)).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(cell(3, 2)).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('textbox', { name: '외관 측정 결과' })).toHaveFocus();
    await user.keyboard('{ArrowUp}');
    expect(cell(3, 2)).toHaveFocus();
    await user.keyboard('{ArrowLeft}{ArrowUp}{ArrowUp}');
    expect(cell(1, 1)).toHaveFocus();
    await user.keyboard('{ArrowLeft}{ArrowUp}');
    expect(cell(1, 1)).toHaveFocus();
  });

  it('←→ 는 입력 중인 커서 위치와 관계없이 옆 측정칸으로 이동한다', async () => {
    const user = userEvent.setup();
    render(
      <MeasurementTable
        items={[item({})]}
        values={{ 11: ['6.7', '', ''] }}
        versionAcceptance={0}
        judgments={{}}
        disabled={false}
        onChange={() => undefined}
        onJudge={() => undefined}
      />,
    );
    const first = screen.getByRole('textbox', { name: '항목 1 n1 측정값' });
    await user.click(first);
    (first as HTMLInputElement).setSelectionRange(1, 1);
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('textbox', { name: '항목 1 n2 측정값' })).toHaveFocus();
    await user.keyboard('{ArrowLeft}');
    expect(first).toHaveFocus();
  });
  it('엑셀의 2행·3열을 붙여넣으면 모든 측정값을 한 번에 유지한다', () => {
    const Grid = () => {
      const [form, setForm] = useState(emptyForm('2026-12-18T00:00:00Z'));
      return <MeasurementTable items={[item({}), item({ inspectionItemSpecId: 12, sequenceNo: 2 })]}
        values={form.values} judgments={{}} versionAcceptance={0} disabled={false}
        onChange={() => undefined} onJudge={() => undefined}
        onPasteValues={(edits) => setForm(withMeasurementEdits(form, edits))} />;
    };
    render(<Grid />);
    fireEvent.paste(screen.getByRole('textbox', { name: '항목 1 n1 측정값' }), {
      clipboardData: { getData: () => '1\t2\t3\r\n4\t5\t6\r\n' },
    });
    for (let row = 1; row <= 2; row += 1) for (let col = 1; col <= 3; col += 1) {
      expect(screen.getByRole('textbox', { name: `항목 ${row} n${col} 측정값` })).toHaveValue(String((row - 1) * 3 + col));
    }
  });

  it('체크박스 없이 입력칸을 드래그해 선택한 사각형의 셀만 일괄 입력한다', () => {
    const apply = vi.fn();
    render(<MeasurementTable items={[item({ inspectionItemName: '외경' }), item({ inspectionItemSpecId: 12, inspectionItemName: '내경', sequenceNo: 2 })]}
      values={{}} judgments={{}} versionAcceptance={0} disabled={false}
      onChange={() => undefined} onJudge={() => undefined} onPasteValues={apply} />);
    const cell = (row: number, col: number) => screen.getByRole('textbox', { name: `항목 ${row} n${col} 측정값` });
    dragInspectionCells(cell(1, 2), cell(2, 3));
    fireEvent.change(cell(1, 2), { target: { value: '6.76' } });
    expect(apply).toHaveBeenLastCalledWith([
      { itemId: 11, sample: 1, text: '6.76' }, { itemId: 11, sample: 2, text: '6.76' },
      { itemId: 12, sample: 1, text: '6.76' }, { itemId: 12, sample: 2, text: '6.76' },
    ]);
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByRole('button', { name: '선택 행에 적용' })).toBeNull();
    expect(screen.queryByRole('textbox', { name: '일괄 입력값' })).toBeNull();
  });

});

describe('오늘 입고 — 공장 하루', () => {
  it('공장 시간(+07:00) 기준 오늘 0시부터 다음 날 0시 전까지다', () => {
    expect(plantTodayRange(new Date('2026-10-29T18:00:00Z'))).toEqual({
      requestedAtFrom: '2026-10-30T00:00:00+07:00',
      requestedAtTo: '2026-10-30T17:00:00.000Z',
    });
  });
});
