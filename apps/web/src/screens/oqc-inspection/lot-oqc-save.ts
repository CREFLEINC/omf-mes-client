import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { useApiClient } from '../../patterns/api-context';
import { INSPECTION_HUB_COUNTS_KEY } from '../../patterns/inspection-hub-counts';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import type { ApiCallResult } from '../../patterns/request';
import { dispositionKeys } from '../disposition-decision/queries';
import { oqcInspectionKeys } from './queries';

export type LotOqcInspectionCreate = components['schemas']['LotOqcInspectionCreate'];
type LotOqcInspectionResult = components['schemas']['LotOqcInspectionResult'];

const t = messages.oqcInspection;
const blocked = messages.popLotOqc.blocked;

export const LOT_TARGET = 'LOT';
const WORKER_HEADER = 'X-Worker-No';
const CONFLICT = 409;
const REASON_REQUIRED_JUDGMENTS: readonly string[] = ['HELD', 'REJECTED'];

const LOT_JUDGMENTS: readonly LotOqcInspectionCreate['overallJudgmentCode'][] = [
  'ACCEPTED',
  'REJECTED',
  'HELD',
];

export const toLotJudgment = (code: string): LotOqcInspectionCreate['overallJudgmentCode'] | null =>
  LOT_JUDGMENTS.find((value) => value === code) ?? null;

export const lotQuantityDraft = (
  judgmentCode: string,
  qty: number,
): { accepted: string; rejected: string; held: string } => ({
  accepted: judgmentCode === '' || judgmentCode === 'ACCEPTED' ? String(qty) : '',
  rejected: judgmentCode === 'REJECTED' ? String(qty) : '',
  held: judgmentCode === 'HELD' ? String(qty) : '',
});

export const needsLotReinspectionReason = (lastJudgmentCode: string | null | undefined): boolean =>
  lastJudgmentCode !== null &&
  lastJudgmentCode !== undefined &&
  REASON_REQUIRED_JUDGMENTS.includes(lastJudgmentCode);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isBlockedCode = (code: string): code is Exclude<keyof typeof blocked, 'other'> =>
  code !== 'other' && code in blocked;

export const lotBlockedText = (code: unknown): string => {
  if (code === 'LOT_DEFECTIVE') return t.lotJudgment.defective;
  const entry = typeof code === 'string' && isBlockedCode(code) ? blocked[code] : blocked.other;
  return `${entry.title}. ${entry.detail}`;
};

const restated = <TData>(result: ApiCallResult<TData>): ApiCallResult<TData> => {
  if (!isRecord(result.error)) return result;
  const raw = result.error;

  if (result.response.status === CONFLICT) {
    if (typeof raw.code === 'string' && isBlockedCode(raw.code)) {
      return {
        ...result,
        error: {
          errors: [{ scope: 'screen', code: 'STATE_LOCKED', message: lotBlockedText(raw.code) }],
        },
      };
    }
    const message = raw.code === 'DUPLICATE_KEY' ? t.save.duplicateRound : lotBlockedText(raw.code);
    return { ...result, error: { ...raw, message, detail: '' } };
  }

  if (!Array.isArray(raw.errors)) return result;
  return {
    ...result,
    error: {
      ...raw,
      errors: raw.errors.map((item: unknown) =>
        isRecord(item) && item.field === WORKER_HEADER
          ? { ...item, scope: 'screen', message: t.lotJudgment.workerMissing }
          : item,
      ),
    },
  };
};

export const useSaveLotOqc = (
  inspectionRequestId: number | null,
  onSaved: () => void,
): MasterWriteResult<LotOqcInspectionCreate> => {
  const { client } = useApiClient();

  return useMasterWrite<LotOqcInspectionCreate, LotOqcInspectionResult>({
    request: async (body, headers) =>
      restated(
        await client.POST('/quality/lot-oqc-inspections', {
          params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
          body,
        }),
      ),
    etagPath: null,
    invalidateKeys: [
      oqcInspectionKeys.rounds(inspectionRequestId ?? 0),
      oqcInspectionKeys.detail(inspectionRequestId ?? 0),
      oqcInspectionKeys.nonconformances(inspectionRequestId ?? 0),
      oqcInspectionKeys.queues(),
      dispositionKeys.all,
      INSPECTION_HUB_COUNTS_KEY,
      ['pqc-panel', 'measurements'],
    ],
    knownFields: ['overallJudgmentCode', 'reinspectionReasonCode'],
    keyLifetime: 'until-applied',
    onSuccess: onSaved,
  });
};
