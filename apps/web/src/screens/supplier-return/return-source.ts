import { messages } from '@omf-mes/i18n';

const t = messages.supplierReturn;

export const DISPOSITION_DECISION_SOURCE = 'DISPOSITION_DECISION';

export interface ReturnDisposition {
  dispositionDecisionId: number;
  decisionQty: number;
  followUpQty: number;
  returnPlanCode?: string | null;
  isInterplantReturn?: boolean;
}

export const plannedReplacementOf = (
  disposition: Pick<ReturnDisposition, 'returnPlanCode'> | undefined,
): boolean | undefined =>
  disposition?.returnPlanCode == null ? undefined : disposition.returnPlanCode !== 'RETURN_ONLY';

export type LotReturnDispositions = ReadonlyMap<number, ReturnDisposition>;

export const remainingReturnQty = (disposition: ReturnDisposition): number =>
  Math.max(0, Number((disposition.decisionQty - disposition.followUpQty).toFixed(6)));

export const pickReturnDisposition = (
  candidates: readonly ReturnDisposition[],
): ReturnDisposition | undefined =>
  candidates.find((candidate) => remainingReturnQty(candidate) > 0) ?? candidates[0];

export type ReturnSource =
  { kind: 'receipt' } | { kind: 'disposition'; disposition: ReturnDisposition } | { kind: 'mixed' };

export const describeReturnSource = (
  lotIds: readonly number[],
  dispositions: LotReturnDispositions,
): ReturnSource => {
  const found = lotIds.map((lotId) => dispositions.get(lotId));
  const decisionIds = new Set(found.map((entry) => entry?.dispositionDecisionId ?? null));
  const [first] = found;

  if (decisionIds.size > 1) return { kind: 'mixed' };
  if (first === undefined) return { kind: 'receipt' };

  return { kind: 'disposition', disposition: first };
};

export interface ReturnSourceGate {
  source: ReturnSource;
  isLoading: boolean;
  totalQty: number;
}

export const returnSourceBlockReason = (gate: ReturnSourceGate): string | null => {
  if (gate.isLoading) return t.returnSource.loading;
  if (gate.source.kind === 'mixed') return t.returnSource.mixed;
  if (gate.source.kind !== 'disposition') return null;

  if (gate.source.disposition.isInterplantReturn === true) return t.returnSource.interplant;

  const remaining = remainingReturnQty(gate.source.disposition);

  if (remaining <= 0) return t.returnSource.settled;

  return gate.totalQty > remaining ? t.returnSource.overRemaining(remaining) : null;
};
