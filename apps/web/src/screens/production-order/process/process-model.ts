import { activeLocale, messages } from '@omf-mes/i18n';

import { josa as koreanJosa } from '../../../patterns/josa';
import type { ProcessStepKey } from '../worklist-model';

const t = messages.erpWorkOrderFlow.process.remaining;

export const STEP_KEYS: ProcessStepKey[] = ['master', 'plan', 'assign', 'release'];

export interface Guidance {
  text: string;
}

export interface StepJudgment {
  complete: boolean;
  guidance: Guidance | null;
  blockedOutside?: 'bom' | 'routing';
}

// 조사는 한국어 문구에만 붙인다(베트남어 문구에 「을/를」이 붙지 않게).
const josa = (word: string, pair: Parameters<typeof koreanJosa>[1]): string =>
  activeLocale() === 'ko' ? koreanJosa(word, pair) : word;

const say = (text: string): Guidance => ({ text });
const proceed = (next: string): Guidance => say(t.canProceed(josa(next, '으로/로')));

export const formatQty = (value: number): string =>
  new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 6 }).format(value);

export interface MasterFacts {
  loading: boolean;
  failed: boolean;
  bomCount: number;
  routingCount: number;
  bomSelected: boolean;
  routingSelected: boolean;
  fixedByPlan?: boolean;
}

export const judgeMaster = (facts: MasterFacts, next: string): StepJudgment => {
  if (facts.loading) return { complete: false, guidance: null };
  if (facts.fixedByPlan === true) return { complete: true, guidance: proceed(next) };
  if (facts.failed) return { complete: false, guidance: say(t.loadFailed) };
  if (facts.bomCount === 0)
    return { complete: false, guidance: say(t.bomMissing), blockedOutside: 'bom' };
  if (facts.routingCount === 0)
    return { complete: false, guidance: say(t.routingMissing), blockedOutside: 'routing' };
  if (!facts.bomSelected)
    return { complete: false, guidance: say(t.bomMissing), blockedOutside: 'bom' };
  if (!facts.routingSelected)
    return { complete: false, guidance: say(t.select(josa('Routing', '을/를'))) };
  return { complete: true, guidance: proceed(next) };
};

export interface PlanFacts {
  pastDate?: boolean;
  loading: boolean;
  rowCount: number;
  unconfirmed: number;
  invalid: { plan: string; field: string; master?: 'bom' | 'routing' } | null;
  saveFailed?: boolean;
  missingLine: string | null;
  slotTaken?: { plan: string; where: string; holder: string } | null;
  slotCheck?: 'checking' | 'failed' | null;
  totalQty: number;
  confirmedQty: number;
  orderQty: number;
}

export interface PlanJudgment extends StepJudgment {
  canConfirm: boolean;
}

export const judgePlan = (facts: PlanFacts, next: string): PlanJudgment => {
  if (facts.loading) return { complete: false, canConfirm: false, guidance: null };
  if (facts.rowCount === 0) return { complete: false, canConfirm: false, guidance: say(t.addPlan) };
  if (facts.pastDate) return { complete: false, canConfirm: false, guidance: say(t.pastPlanDate) };
  if (facts.invalid !== null) {
    const { plan, field, master } = facts.invalid;
    return {
      complete: false,
      canConfirm: false,
      guidance: say(
        master === 'bom'
          ? t.planBomMissing(plan)
          : master === 'routing'
            ? t.planRoutingMissing(plan)
            : t.enter(plan, josa(field, '을/를')),
      ),
    };
  }
  if (facts.slotTaken) {
    const { plan, where, holder } = facts.slotTaken;
    return { complete: false, canConfirm: false, guidance: say(t.slotTaken(plan, where, holder)) };
  }
  if (facts.slotCheck === 'failed')
    return { complete: false, canConfirm: false, guidance: say(t.slotCheckFailed) };
  if (facts.slotCheck === 'checking')
    return { complete: false, canConfirm: false, guidance: say(t.slotChecking) };
  if (facts.saveFailed === true) {
    return { complete: false, canConfirm: false, guidance: say(t.saveFailed) };
  }
  if (facts.missingLine !== null) {
    return { complete: false, canConfirm: false, guidance: say(t.chooseLine(facts.missingLine)) };
  }
  if (facts.totalQty < facts.orderQty) {
    return {
      complete: false,
      canConfirm: false,
      guidance: say(t.qtyShort(formatQty(facts.orderQty - facts.totalQty))),
    };
  }
  const over =
    facts.totalQty > facts.orderQty
      ? say(t.qtyOver(formatQty(facts.totalQty - facts.orderQty)))
      : null;
  if (facts.unconfirmed > 0)
    return { complete: false, canConfirm: true, guidance: over ?? proceed(next) };
  if (facts.confirmedQty < facts.orderQty) {
    return {
      complete: false,
      canConfirm: false,
      guidance: say(t.qtyShort(formatQty(facts.orderQty - facts.confirmedQty))),
    };
  }
  return { complete: true, canConfirm: false, guidance: over ?? proceed(next) };
};

export interface AssignFacts {
  loading: boolean;
  pending: number;
  blocked: number;
  unsaved: string | null;
  firstBlocked: { operation: string; field: string | null; finding: string | null } | null;
}

export const judgeAssign = (facts: AssignFacts, next: string): StepJudgment => {
  if (facts.loading) return { complete: false, guidance: say(t.checking) };
  if (facts.unsaved !== null)
    return { complete: false, guidance: say(t.saveChanges(facts.unsaved)) };
  if (facts.pending === 0) return { complete: false, guidance: say(t.noWorkOrders) };
  if (facts.blocked > 0) {
    const first = facts.firstBlocked;
    const head = t.unassigned(facts.blocked);
    if (first === null) return { complete: false, guidance: say(`${head} ${t.pickUnassigned}`) };
    if (first.field !== null) {
      return {
        complete: false,
        guidance: say(`${head} ${t.choose(first.operation, josa(first.field, '을/를'))}`),
      };
    }
    return {
      complete: false,
      guidance: say(
        `${head} ${t.resolve(josa(`「${(first.finding ?? '').replace(/\.$/, '')}」`, '을/를'))}`,
      ),
    };
  }
  return { complete: true, guidance: proceed(next) };
};

export const nextIncompleteId = (
  orderedIds: readonly number[],
  blockedIds: ReadonlySet<number>,
  savedId: number,
  savedReady: boolean,
): number | null => {
  if (!savedReady) return null;
  const at = orderedIds.indexOf(savedId);
  const rotated = [...orderedIds.slice(at + 1), ...orderedIds.slice(0, Math.max(at, 0))];
  return rotated.find((id) => id !== savedId && blockedIds.has(id)) ?? null;
};

export const judgeRelease = (missingLotItem: string | null): Guidance =>
  missingLotItem === null ? say(t.releaseFinal) : say(t.enterLot(missingLotItem));

export const firstOpenStep = (
  judgments: Record<Exclude<ProcessStepKey, 'release'>, StepJudgment>,
): ProcessStepKey => {
  if (!judgments.master.complete) return 'master';
  if (!judgments.plan.complete) return 'plan';
  if (!judgments.assign.complete) return 'assign';
  return 'release';
};

export const canEnter = (
  step: ProcessStepKey,
  judgments: Record<Exclude<ProcessStepKey, 'release'>, StepJudgment>,
): boolean => {
  const index = STEP_KEYS.indexOf(step);
  return STEP_KEYS.slice(0, index).every(
    (key) => key === 'release' || judgments[key as Exclude<ProcessStepKey, 'release'>].complete,
  );
};
