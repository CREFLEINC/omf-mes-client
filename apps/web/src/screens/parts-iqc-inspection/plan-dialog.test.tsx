import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

const session = vi.hoisted(() => ({ permissions: ['W-06-02'] as string[] | undefined }));
vi.mock('../../patterns/session', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../patterns/session')>()),
  useSession: () => ({ session: { permissions: session.permissions } }),
}));

const navigate = vi.hoisted(() => vi.fn());
vi.mock('react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router')>()),
  useNavigate: () => navigate,
}));

const { PlanDialog } = await import('./plan-dialog');

const version = {
  inspectionPlanVersionId: 11,
  inspectionPlanId: 7,
  planVersion: 2,
  effectiveFrom: '2026-01-01',
  samplingMethodCode: 'SAMPLE_BY_LOT',
  samplingRatio: 10,
  aqlValue: 0.65,
  acceptanceNumber: 1,
  inspectionFrequencyCode: 'PRODUCTION_LOT',
  statusCode: 'CONFIRMED',
} as never;
const specs = [
  {
    inspectionItemSpecId: 1,
    inspectionPlanVersionId: 11,
    sequenceNo: 1,
    inspectionItemCode: 'D1',
    inspectionItemName: 'Kích thước ① Đường kính ngoài',
    dataTypeCode: 'NUMERIC',
    inspectionMethodCode: 'MEASUREMENT',
    measurementCount: 10,
    requiredFlag: true,
    automaticJudgment: true,
    targetValue: 4,
    lowerLimit: 3.9,
    upperLimit: 4.1,
    acceptanceNumber: 0,
  },
  {
    inspectionItemSpecId: 2,
    inspectionPlanVersionId: 11,
    sequenceNo: 2,
    inspectionItemCode: 'V1',
    inspectionItemName: 'Ngoại quan (외관)',
    dataTypeCode: 'BOOLEAN',
    inspectionMethodCode: 'VISUAL',
    measurementCount: 1,
    requiredFlag: true,
    automaticJudgment: true,
  },
] as never[];

const renderDialog = (seqNo?: number) =>
  render(
    <PlanDialog
      {...(seqNo === undefined ? {} : { seqNo })}
      planCode="IQC-AA205-1"
      itemParts={{ code: '0090040302', name: 'BUSH' }}
      version={version}
      specs={specs}
      drawings={null}
      onClose={() => undefined}
    />,
  );

describe('검사 기준 조회 팝업 (사용자 지시 2026-10-30)', () => {
  afterEach(() => {
    session.permissions = ['W-06-02'];
    vi.restoreAllMocks();
  });

  it('「수정」은 새 창 없이 검사 기준 화면으로 옮겨 그 기준 · 버전을 연다', async () => {
    renderDialog();
    await userEvent.click(screen.getByRole('button', { name: '수정' }));
    expect(navigate).toHaveBeenCalledWith('/master-data/inspection-standard?plan=7&ver=11');
  });
});
