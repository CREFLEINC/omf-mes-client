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
  attachments?: (
    matchedLotIds: readonly number[],
    staged: StagedAttachments,
    onLinked: (lotIds: number[]) => void,
  ) => ReactNode;
  onSavedAndConfirm?: () => void;
}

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
    queryFn: () =>
      runRequest(() =>
        client.GET('/quality/inspection-results/{inspectionResultId}', {
          params: { path: { inspectionResultId: resultId as number } },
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
  const matchChange = useRef<((lotIds: number[]) => void) | null>(null);
  latest.current = { matched, reason };
  const matchDirty =
    matched.length !== base.match.length || matched.some((id) => !base.match.includes(id));

  const lots = inspection.lots ?? [];
  /** 첨부 파일의 「LOT 번호 연결·수정」은 곧 자재 관리 LOT 매칭이다(#493) — 고른 LOT 으로 매칭을 맞춘다. */
  const linkToMatch = (lotIds: number[]): void => {
    (matchChange.current ?? setMatched)([...lotIds]);
  };
  const baseMatch = useRef(base.match);
  baseMatch.current = base.match;
  const staged = useStagedAttachments(inspection.inspectionRequestId, lots);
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
    matchedLotIds: matched,
    judgmentCode: judgment,
  });
  const needsReason = overridden.length > 0;
  const matchError = checked === 'all' && matched.length === 0 ? t.matchRequired : null;
  const reasonError = checked && needsReason && reason === null ? t.reasonRequired : null;
  const validate = (draft = false): boolean => {
    setChecked((was) => (was === 'all' || !draft ? 'all' : 'draft'));
    if (draft && matched.length === 0) return true;
    return matched.length > 0 && (!needsReason || reason !== null);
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
        aria-label={editing === null ? t.addTitle(pinnedSeqNo) : t.editTitle(pinnedSeqNo)}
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
                  matchChange.current = onMatchChange;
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
                ready: matched.length > 0 && (!needsReason || reason !== null),
                reinspectionReasonCode: reason,
                onCancel: requestClose,
                onSaved,
                onDraftSaved: (inspectionResultId) => {
                  setSavedResultId(inspectionResultId);
                  setBase({ match: [...latest.current.matched], reason: latest.current.reason });
                },
                ...(attachments === undefined
                  ? {}
                  : { attachments: attachments(matched, staged, linkToMatch) }),
                fileOnMatched:
                  staged.fileAfterSync(base.match, matched) ||
                  (staged.files.length > 0 && matched.length > 0),
                uploadStaged: async () =>
                  (await staged.syncLinks(baseMatch.current, latest.current.matched)) &&
                  (await staged.upload(latest.current.matched)),
                uploading: staged.uploading,
                ...(onSavedAndConfirm === undefined ? {} : { onSavedAndConfirm }),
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
