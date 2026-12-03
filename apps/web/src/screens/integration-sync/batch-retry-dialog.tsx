import { Button, Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import type { BatchResultView } from './batch-result';

const t = messages.integrationSync;

export interface BatchRetryDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  /** 확인 단계의 문구에 들어가는 건수. */
  selectedCount: number;
  isSaving: boolean;
  /** 결과를 받았으면 결과 단계다. null이면 확인 단계다. */
  result: BatchResultView | null;
  /** 요청 자체가 실패했을 때의 표시(권한 없음·형식 오류·연결 끊김 등). */
  banner: ReactNode;
}

/**
 * 선택 일괄 재처리 — 확인과 결과를 한 창에서 이어 보인다.
 *
 * **바깥 어둠 클릭으로 닫히지 않는다.** 여러 건을 한 번에 보내는 조작의 확인이고,
 * 결과 단계에서는 건별 사유가 이 창에만 있어 잘못 닫히면 무엇이 실패했는지 알 길이 없다.
 */
export const BatchRetryDialog = ({
  open,
  onClose,
  onConfirm,
  selectedCount,
  isSaving,
  result,
  banner,
}: BatchRetryDialogProps) => {
  const isResultPhase = result !== null;

  return (
    <Dialog
      /* 확인 · 결과 두 단계가 한 창이다 — 제목 아이콘도 같다(omf-all-around#378). */
      className="dialog-icon-refresh"
      open={open}
      onClose={onClose}
      closeOnBackdropClick={false}
      /* 닫기는 [취소] · [닫기] 하나(창의 X 단추는 두지 않는다 · #358). */
      showCloseButton={false}
      title={isResultPhase ? t.batch.resultTitle : t.batch.confirmTitle(selectedCount)}
      footer={
        isResultPhase ? (
          <Button variant="outlined" onClick={onClose}>
            {messages.common.close}
          </Button>
        ) : (
          <>
            <Button variant="outlined" onClick={onClose}>
              {messages.common.cancel}
            </Button>
            {/* loading이 곧 비활성이다 — 연타해도 같은 요청이 두 번 나가지 않는다. */}
            <Button loading={isSaving} onClick={onConfirm}>
              {t.actions.batchRetry}
            </Button>
          </>
        )
      }
    >
      {banner}

      {result === null ? (
        <>
          {/* 대상 — 「대상 N건」(단건 재처리 창과 같은 짜임 · #358). */}
          <p className="integration-sync-confirm-target">
            <strong>{t.batch.targetLabel}</strong>
            <span className="integration-sync-confirm-chip">
              {messages.common.paneList.count(selectedCount)}
            </span>
          </p>
          <p>{t.batch.confirmDescription}</p>
        </>
      ) : (
        <div className="dialog-stack">
          {/* 성공이 하나도 없으면 성공 안내를 내지 않는다. 실패 목록만 남는다. */}
          {result.summary !== null && <p>{result.summary}</p>}

          {/* 못 한 건마다 회색 상자 하나(건 · 아래 까닭) — 판정 수정 막힘 창과 같은 모양(omf-all-around#378). */}
          {result.failed.length > 0 && (
            <section className="field-cell" aria-label={t.batch.failedListLabel}>
              <span className="field-label">{t.batch.failedListLabel}</span>
              <ul className="iqc-inbound-confirm-lines">
                {result.failed.map((item, index) => (
                  <li key={`${String(index)}-${item.label}`}>
                    <strong>{item.label}</strong>
                    {item.reasons.map((reason) => (
                      <span key={reason} className="parts-iqc-muted">
                        {reason}
                      </span>
                    ))}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </Dialog>
  );
};
