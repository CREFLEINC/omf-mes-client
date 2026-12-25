import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { PuButton, PuChip, PuDialog } from '../../patterns/pop-uniform';
import type { useReissueReasons } from '../pop-material-lot-label/queries';
import { ReasonPicker } from '../pop-material-lot-label/reason-picker';
import './uniform.css';

const t = messages.popDirectLotLabel;

export const DirectReasonDialog = ({
  reasons,
  count,
  needCount,
  isReprint,
  onCancel,
  onConfirm,
}: {
  reasons: ReturnType<typeof useReissueReasons>;
  count: number;
  needCount: number | null;
  isReprint: boolean;
  onCancel: () => void;
  onConfirm: (code: string) => void;
}) => {
  const [code, setCode] = useState<string | null>(null);

  return (
    <PuDialog
      title={t.reasons.title}
      wide
      onClose={onCancel}
      footer={
        <>
          <PuButton onClick={onCancel}>{messages.popUniform.dialog.cancel}</PuButton>
          <PuButton
            variant="primary"
            icon="print"
            disabled={code === null}
            onClick={() => {
              if (code !== null) onConfirm(code);
            }}
          >
            {isReprint ? t.bar.reprint : t.reasons.confirm(count)}
          </PuButton>
        </>
      }
    >
      <div className="pdl-reasons">
        <ReasonPicker
          reasons={reasons.data ?? []}
          isLoading={reasons.isPending}
          isError={reasons.isError}
          selected={code}
          isLocked={false}
          onSelect={setCode}
          label={t.reasons.label}
          hint={
            code === null ? (
              <PuChip tone="bad">
                {needCount === null ? t.reasons.need : t.reasons.needFailed(needCount)}
              </PuChip>
            ) : undefined
          }
        />
      </div>
    </PuDialog>
  );
};
