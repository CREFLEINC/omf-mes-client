import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { PuButton, PuChip, PuCount, PuNote, PuRemoveButton } from '../../patterns/pop-uniform';
import { WorkerNoDialog } from '../../patterns/worker-no-dialog';

const t = messages.workStart.coWorkers;

export const CREW_MAX = 4;

export interface CrewMember {
  key: string;
  workerId: number;
  workerNo: string | null;
  workerName: string | null;
  role: 'MAIN' | 'SUB';
  workSessionWorkerId: number | null;
}

export interface CrewPanelProps {
  members: CrewMember[];
  disabled: boolean;
  error: string | null;
  onAdd: (workerNo: string) => Promise<string | null>;
  onRemove: (member: CrewMember) => void;
}

const nameOf = (member: CrewMember): string =>
  member.workerName !== null && member.workerNo !== null
    ? t.name(member.workerName, member.workerNo)
    : (member.workerName ?? member.workerNo ?? t.unknown);

export const CrewPanel = ({ members, disabled, error, onAdd, onRemove }: CrewPanelProps) => {
  const [isAdding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [isChecking, setChecking] = useState(false);
  const isFull = members.length >= CREW_MAX;

  const close = () => {
    setAdding(false);
    setAddError(null);
  };

  const submit = async (workerNo: string) => {
    setChecking(true);
    const reason = await onAdd(workerNo);
    setChecking(false);

    if (reason === null) close();
    else setAddError(reason);
  };

  return (
    <div className="ws-group" role="group" aria-label={t.title}>
      <h3 className="ws-group-title">
        {t.title} <PuCount>{t.count(members.length, CREW_MAX)}</PuCount>
      </h3>

      <ul className="ws-crew">
        {members.map((member) => (
          <li key={member.key} className="ws-member">
            <PuChip tone={member.role === 'MAIN' ? 'info' : 'idle'}>
              {member.role === 'MAIN' ? t.main : t.sub}
            </PuChip>
            <span className="ws-member-name">{nameOf(member)}</span>
            {member.role === 'SUB' && (
              <PuRemoveButton
                label={t.remove(nameOf(member))}
                disabled={disabled}
                onClick={() => {
                  onRemove(member);
                }}
              />
            )}
          </li>
        ))}
        <li>
          <PuButton
            disabled={disabled || isFull}
            onClick={() => {
              setAdding(true);
            }}
          >
            {t.add}
          </PuButton>
        </li>
      </ul>

      {error !== null && <PuNote tone="bad">{error}</PuNote>}

      <WorkerNoDialog
        open={isAdding}
        title={t.dialogTitle}
        confirmLabel={t.confirm}
        cancelLabel={t.cancel}
        isChecking={isChecking}
        error={addError}
        onCancel={close}
        onDraftChange={() => {
          setAddError(null);
        }}
        onSubmit={(workerNo) => {
          void submit(workerNo);
        }}
      />
    </div>
  );
};
