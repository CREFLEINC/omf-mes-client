import { messages } from '@omf-mes/i18n';

import { PuButton, PuEmpty } from '../../patterns/pop-uniform';
import { WorkerNoDialog } from '../../patterns/worker-no-dialog';

const t = messages.workStart.worker;

export interface WorkerPanelProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (workerNo: string) => void;
  onDiscard: () => void;
  onRetry: () => void;
  isChecking: boolean;
  error: string | null;
}

export const WorkerPanel = ({
  isOpen,
  onOpenChange,
  onSubmit,
  onDiscard,
  onRetry,
  isChecking,
  error,
}: WorkerPanelProps) => {
  return (
    <div className="ws-group" role="group" aria-label={t.title}>
      <h3 className="ws-group-title">{t.title}</h3>
      <PuEmpty icon="keyboard" title={t.empty} hint={t.emptyHint} />
      <div>
        <PuButton
          onClick={() => {
            onOpenChange(true);
          }}
        >
          {t.open}
        </PuButton>
      </div>

      <WorkerNoDialog
        open={isOpen}
        title={t.dialogTitle}
        confirmLabel={t.confirm}
        cancelLabel={t.cancel}
        isChecking={isChecking}
        error={error}
        errorAction={
          error === t.lookupFailed ? (
            <PuButton size="sm" onClick={onRetry}>
              {t.retry}
            </PuButton>
          ) : undefined
        }
        onCancel={() => {
          onOpenChange(false);
          onDiscard();
        }}
        onDraftChange={onDiscard}
        onSubmit={onSubmit}
      />
    </div>
  );
};
