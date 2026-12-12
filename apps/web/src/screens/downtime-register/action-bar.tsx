import { messages } from '@omf-mes/i18n';

import { PuActionBar, PuButton } from '../../patterns/pop-uniform';

import type { GateVerdict } from './terminal-gating';

const t = messages.downtimeRegister;

export type SaveBlock =
  | 'worker-missing'
  | 'equipment-missing'
  | 'gate-denied'
  | 'gate-unidentified'
  | 'gate-unavailable'
  | 'gate-checking'
  | 'ongoing-exists'
  | null;

export interface SaveBlockInput {
  workerNo: string | null;
  equipmentId: number | null;
  terminalId: number | null;
  gate: GateVerdict;
  hasOngoing: boolean;
}

export const resolveSaveBlock = ({
  workerNo,
  equipmentId,
  terminalId,
  gate,
  hasOngoing,
}: SaveBlockInput): SaveBlock => {
  if (workerNo === null) return 'worker-missing';
  if (equipmentId === null) {
    return terminalId === null ? 'gate-unidentified' : 'equipment-missing';
  }
  if (gate === 'denied') return 'gate-denied';
  if (gate === 'unidentified') return 'gate-unidentified';
  if (gate === 'unavailable') return 'gate-unavailable';
  if (gate === 'checking') return 'gate-checking';
  if (hasOngoing) return 'ongoing-exists';

  return null;
};

export const describeSaveBlock = (block: SaveBlock): string | null => {
  switch (block) {
    case 'worker-missing':
      return messages.popChrome.workerMissing;
    case 'equipment-missing':
      return t.errors.equipmentMissing;
    case 'gate-denied':
      return t.errors.gateDenied;
    case 'gate-unidentified':
      return t.errors.gateUnidentified;
    case 'gate-unavailable':
      return t.errors.gateUnavailable;
    case 'gate-checking':
      return t.errors.gateChecking;
    case 'ongoing-exists':
      return t.ongoing.blocksNew;
    case null:
      return null;
  }
};

export interface ActionBarProps {
  block: SaveBlock;
  isEmpty: boolean;
  isIncomplete: boolean;
  blockedReason: string | null;
  onReset: () => void;
  onSave: () => void;
  onBack?: () => void;
}

export const ActionBar = ({
  block,
  isEmpty,
  isIncomplete,
  blockedReason,
  onReset,
  onSave,
  onBack,
}: ActionBarProps) => (
  <PuActionBar>
    {onBack !== undefined && <PuButton onClick={onBack}>{t.quick.back}</PuButton>}
    <PuButton icon="reset" disabled={isEmpty} onClick={onReset}>
      {t.actions.reset}
    </PuButton>
    <PuButton
      variant="primary"
      disabled={block !== null || isIncomplete}
      title={blockedReason ?? undefined}
      onClick={onSave}
    >
      {t.actions.save}
    </PuButton>
  </PuActionBar>
);

export interface QuickActionBarProps {
  hasOngoing: boolean;
  block: SaveBlock;
  canClose: boolean;
  reasonPicked: boolean;
  blockedReason: string | null;
  onManual: () => void;
  onStart: () => void;
  onClose: () => void;
}

export const QuickActionBar = ({
  hasOngoing,
  block,
  canClose,
  reasonPicked,
  blockedReason,
  onManual,
  onStart,
  onClose,
}: QuickActionBarProps) => (
  <PuActionBar>
    {hasOngoing ? (
      <PuButton variant="primary" disabled={!canClose} onClick={onClose}>
        {t.ongoing.close}
      </PuButton>
    ) : (
      <>
        <PuButton onClick={onManual}>{t.quick.manual}</PuButton>
        <PuButton
          variant="primary"
          disabled={block !== null || !reasonPicked}
          title={blockedReason ?? undefined}
          onClick={onStart}
        >
          {t.quick.start}
        </PuButton>
      </>
    )}
  </PuActionBar>
);
