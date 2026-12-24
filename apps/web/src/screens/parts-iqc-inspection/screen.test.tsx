import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { MeasurementTable } from './measurement-table';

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
});
