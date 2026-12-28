import { Button, Dialog } from '@crefle/web-ui';
import type { InspectionResultSummaryForward } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';
import { useRef, useState, type ReactNode } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { DialogWidthGrip } from '../../patterns/dialog-width-grip';
import { runRequest } from '../../patterns/request';
import { useMeasurements } from '../iqc-inspection/queries';
import { useStagedAttachments, type StagedAttachments } from './inbound-attachments';
import type { InboundInspection } from './inbound-queries';
import type { InspectionFormDrawer, InspectionFormDraft } from './inspection-detail';
import { LotMatchField } from './lot-match-field';
import { overriddenLotsOf } from './lot-judgment';

import { ReinspectionReasonField } from './reinspection-reason-field';

const t = messages.iqcInboundLot.drawer;
const leave = messages.common.unsavedLeave;

export interface ResultDrawerProps {
  inspection: InboundInspection;
  uomCode: string;
  editing: InspectionResultSummaryForward | null;
  seqNo: number;
  preselectedLotIds?: readonly number[];
  renderForm: (args: {
    drawer: InspectionFormDrawer;
    draft: InspectionFormDraft | null;
    formKey: string;
    onDirtyChange: (dirty: boolean) => void;
  }) => ReactNode;
  onClose: () => void;
  onSaved: () => void;
  attachments?: (matchedLotIds: readonly number[], staged: StagedAttachments) => ReactNode;
  onSavedAndConfirm?: () => void;
}

const draftResultKey = (inspectionRequestId: number): string =>
  `omf-mes:iqc-inspection:draft-result:${String(inspectionRequestId)}`;

/** [임시 저장]으로 마지막에 남긴 결과 — 서버는 임시 저장과 제출을 가르지 않아 이 화면이 기억한다(#493). */
export const readDraftResultId = (inspectionRequestId: number): number | null => {
  try {
    const raw = window.localStorage.getItem(draftResultKey(inspectionRequestId));
    return raw === null ? null : Number(raw);
  } catch {
    return null;
  }
};

const storeDraftResultId = (inspectionRequestId: number, resultId: number | null): void => {
  try {
    if (resultId === null) window.localStorage.removeItem(draftResultKey(inspectionRequestId));
    else window.localStorage.setItem(draftResultKey(inspectionRequestId), String(resultId));
  } catch {}
};

export const ResultDrawer = ({
  inspection,
  uomCode,
  editing,
  seqNo,
  preselectedLotIds = [],
  renderForm,
  onClose,
  onSaved,
  attachments,
  onSavedAndConfirm,
}: ResultDrawerProps) => {
  const { client } = useApiClient();
  const resultId = editing?.inspectionResultId ?? null;
  const full = useQuery({
    queryKey: ['iqc-inbound-lot', 'result', resultId ?? 0] as const,
    enabled: resultId !== null,
    staleTime: 0,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/quality/inspection-results/{inspectionResultId}', {
          params: { path: { inspectionResultId: resultId as number } },
          signal,
        }),
      ),
  });
  const measurements = useMeasurements(resultId);

  const [base, setBase] = useState(() => ({
    match: [...(editing?.matchedLotIds ?? preselectedLotIds)],
    reason: editing?.reinspectionReasonCode ?? null,
  }));
  const [matched, setMatched] = useState<number[]>(base.match);
  const [judgment, setJudgment] = useState<string | null>(null);
  const [reason, setReason] = useState<string | null>(base.reason);
  // 'draft' = 임시 저장이 본 것 — 매칭 없음은 오류로 보이지 않는다(#493).
  const [checked, setChecked] = useState<false | 'draft' | 'all'>(false);
  const [formDirty, setFormDirty] = useState(false);
  const [asking, setAsking] = useState(false);
  const [savedResultId, setSavedResultId] = useState<number | null>(resultId);
  const [pinnedSeqNo] = useState(seqNo);
  const latest = useRef({ matched, reason });
  latest.current = { matched, reason };
  const matchDirty =
    matched.length !== base.match.length || matched.some((id) => !base.match.includes(id));

  const lots = inspection.lots ?? [];
  /** [제출]·[판정 확정]으로 저장했으면 이 결과는 더는 임시 저장이 아니다. */
  const forgetDraft = (): void => {
    if (
      savedResultId !== null &&
      readDraftResultId(inspection.inspectionRequestId) === savedResultId
    )
      storeDraftResultId(inspection.inspectionRequestId, null);
  };
  const staged = useStagedAttachments(inspection.inspectionRequestId, lots, true);
  // 매칭을 비워 두고 [제출]·[판정 확정]하면 첨부 파일이 연결된 LOT 에 결과를 적용한다(#493 · 사용자 결정 2026-12-14).
  const applied = matched.length > 0 ? matched : staged.linkedLotIds;
  const dirty = formDirty || matchDirty || reason !== base.reason || staged.files.length > 0;

  const requestClose = () => {
    if (dirty) setAsking(true);
    else onClose();
  };
  const loading = resultId !== null && (full.isPending || measurements.isPending);
  const lotNoOf = (lotId: number): string =>
    lots.find((lot) => lot.lotId === lotId)?.lotNo ?? String(lotId);

  const overridden = overriddenLotsOf({
    results: inspection.results ?? [],
    editingResultId: savedResultId,
    seqNo: pinnedSeqNo,
    matchedLotIds: applied,
    judgmentCode: judgment,
  });
  const needsReason = overridden.length > 0;
  const matchError = checked === 'all' && applied.length === 0 ? t.matchRequired : null;
  const reasonError = checked && needsReason && reason === null ? t.reasonRequired : null;
  const validate = (draft = false): boolean => {
    setChecked((was) => (was === 'all' || !draft ? 'all' : 'draft'));
    if (draft && matched.length === 0) return true;
    return applied.length > 0 && (!needsReason || reason !== null);
  };

  const draft: InspectionFormDraft | null =
    editing === null || full.data === undefined
      ? null
      : {
          inspectionResultId: editing.inspectionResultId,
          versionNo: editing.versionNo,
          inspectedQty: full.data.inspectedQty,
          inspectedAt: full.data.inspectedAt ?? editing.inspectedAt,
          overallJudgmentCode: full.data.overallJudgmentCode,
          remarks: full.data.remarks ?? '',
          defects: full.data.defects,
          measured: measurements.data ?? [],
        };

  return (
    <>
      <Dialog
        open
        size="lg"
        className="iqc-result-dialog"
        closeOnBackdropClick={false}
        showCloseButton={false}
        title={editing === null ? t.addTitle(pinnedSeqNo) : t.editTitle(pinnedSeqNo)}
        onClose={requestClose}
      >
        <DialogWidthGrip
          label={messages.partsIqcInspection.dialog.widthGrip}
          storageKey="omf-mes:iqc-result-dialog:width"
        />
        {loading ? (
          <p className="field-note">{t.loading}</p>
        ) : (
          <>
            {renderForm({
              formKey: `${String(inspection.inspectionRequestId)}-${String(resultId ?? 'new')}`,
              draft,
              onDirtyChange: setFormDirty,
              drawer: {
                seqNo: pinnedSeqNo,
                matchedLotIds: matched,
                matchField: (onMatchChange) => {
                  return (
                    <>
                      <LotMatchField
                        layout="table"
                        lots={lots}
                        uomCode={uomCode}
                        value={matched}
                        error={matchError}
                        onChange={onMatchChange}
                      />
                      {needsReason && judgment !== null ? (
                        <ReinspectionReasonField
                          overridden={overridden}
                          lotNoOf={lotNoOf}
                          judgmentCode={judgment}
                          value={reason}
                          error={reasonError}
                          onChange={setReason}
                        />
                      ) : null}
                    </>
                  );
                },
                setMatchedLotIds: setMatched,
                onJudgmentChange: setJudgment,
                validate,
                ready: applied.length > 0 && (!needsReason || reason !== null),
                appliedLotIds: applied,
                reinspectionReasonCode: reason,
                onCancel: requestClose,
                onSaved: () => {
                  forgetDraft();
                  onSaved();
                },
                onDraftSaved: (inspectionResultId) => {
                  storeDraftResultId(inspection.inspectionRequestId, inspectionResultId);
                  setSavedResultId(inspectionResultId);
                  setBase({ match: [...latest.current.matched], reason: latest.current.reason });
                },
                ...(attachments === undefined ? {} : { attachments: attachments(matched, staged) }),
                fileOnMatched: staged.fileAfterSync(applied),
                uploadStaged: () => staged.upload(latest.current.matched),
                uploading: staged.uploading,
                ...(onSavedAndConfirm === undefined
                  ? {}
                  : {
                      onSavedAndConfirm: () => {
                        forgetDraft();
                        onSavedAndConfirm();
                      },
                    }),
              },
            })}
          </>
        )}
      </Dialog>
      {asking && (
        <Dialog
          className="dialog-icon-undo"
          open
          size="sm"
          showCloseButton={false}
          closeOnBackdropClick={false}
          title={leave.title}
          onClose={() => setAsking(false)}
          footer={
            <>
              <Button variant="outlined" onClick={() => setAsking(false)}>
                {leave.keep}
              </Button>
              <Button
                onClick={() => {
                  setAsking(false);
                  onClose();
                }}
              >
                {leave.confirm}
              </Button>
            </>
          }
        >
          <p className="dialog-text">{leave.body}</p>
        </Dialog>
      )}
    </>
  );
};
