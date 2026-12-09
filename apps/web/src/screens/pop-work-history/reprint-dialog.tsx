import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { PuButton, PuChip, PuDialog, PuKv } from '../../patterns/pop-uniform';
import type { useReissueReasons } from '../pop-material-lot-label/queries';
import { ReasonPicker } from '../pop-material-lot-label/reason-picker';
import './uniform.css';

const t = messages.popWorkHistory;

/** 재출력 창 — 대상 · 프린터를 확인하고 재발행 사유를 고른다. 사유는 매번 고른다(사용자 결정 2026-12-09). */
export const ReprintReasonDialog = ({
  reasons,
  target,
  printerName,
  onCancel,
  onConfirm,
}: {
  reasons: ReturnType<typeof useReissueReasons>;
  /** 무엇을 몇 장 찍는지 — 「생산 LOT 라벨 2장」. */
  target: string;
  printerName: string | null;
  onCancel: () => void;
  onConfirm: (code: string) => void;
}) => {
  const [code, setCode] = useState<string | null>(null);

  return (
    <PuDialog
      title={t.reasons.title}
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
            {t.bar.reprint}
          </PuButton>
        </>
      }
    >
      <div className="pwh-reasons">
        <PuKv
          items={[
            { label: t.reasons.target, value: target },
            { label: t.reasons.printer, value: printerName ?? t.none },
          ]}
        />
        <ReasonPicker
          reasons={reasons.data ?? []}
          isLoading={reasons.isPending}
          isError={reasons.isError}
          selected={code}
          isLocked={false}
          onSelect={setCode}
          label={t.reasons.label}
          hint={code === null ? <PuChip tone="bad">{t.reasons.need}</PuChip> : undefined}
        />
      </div>
    </PuDialog>
  );
};
