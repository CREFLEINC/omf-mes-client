import { Button, Dialog } from '@crefle/web-ui';
import type { InspectionResultSummaryForward } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';
import { useRef, useState, type ReactNode } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { DialogWidthGrip } from '../../patterns/dialog-width-grip';
import { runRequest } from '../../patterns/request';
import { useMeasurements } from '../iqc-inspection/queries';
import type { InboundInspection } from './inbound-queries';
import type { InspectionFormDrawer, InspectionFormDraft } from './inspection-detail';
import { LotMatchField } from './lot-match-field';
import { overriddenLotsOf } from './lot-judgment';

import { ReinspectionReasonField } from './reinspection-reason-field';

const t = messages.iqcInboundLot.drawer;
/* 저장 안 한 입력을 두고 닫을 때의 확인 — 관리웹 공통 창과 같은 문구(omf-all-around#378). */
const leave = messages.common.unsavedLeave;

export interface ResultDrawerProps {
  inspection: InboundInspection;
  uomCode: string;
  /** 고칠 결과 — 새로 더하면 `null`. */
  editing: InspectionResultSummaryForward | null;
  /** 제목의 순번 — 고칠 때는 그 결과의 순번, 더할 때는 다음 순번. */
  seqNo: number;
  /** 새로 더할 때 미리 골라 둘 자재 관리 LOT — 그 LOT 을 스캔해 열었을 때(#274). */
  preselectedLotIds?: readonly number[];
  /** 지금 IQC 양식(`InspectionForm`)을 드로어 모드로 그린다 — 상세가 기준 · 도면 · 검사자를 이미 읽어 두었다. */
  renderForm: (args: {
    drawer: InspectionFormDrawer;
    draft: InspectionFormDraft | null;
    formKey: string;
    onDirtyChange: (dirty: boolean) => void;
  }) => ReactNode;
  onClose: () => void;
  onSaved: () => void;
  /** 첨부 파일 표와 [파일 첨부] — 지금 매칭해 둔 LOT 을 받아 그린다(첨부 창이 그 LOT 을 골라 둔다 · 2026-11-30). */
  attachments?: (matchedLotIds: readonly number[]) => ReactNode;
  /** [판정 확정]으로 저장이 끝난 뒤 — 창을 닫고 판정 확정 확인을 잇는다. 주지 않으면 단추가 없다. */
  onSavedAndConfirm?: () => void;
}

/**
 * 결과 추가 · 수정 — 가운데 넓은 창(1200 · 두 단, 사용자 결정 2026-11-30 시안 C). 종전에는 오른쪽 드로어(936 · 2026-11-11)였고
 * 이름(`ResultDrawer` · `drawer`)은 그때 것 그대로다. 왼쪽 단에 검사 대상 · 자재 관리 LOT 매칭(1개 이상 필수 · [전부 선택]) ·
 * 기준서 도면, 오른쪽 단에 입력을 둔다(`InspectionForm` 드로어 모드). 판정과 매칭으로 어떤 LOT 의 불합격 · 보류를 덮게 되면 재검
 * 사유 칸이 나타나고 필수다(판정 규칙 변경 2026-11-12 · FR-021 · FR-023a). 입력 중 닫으면 한 번 묻는다.
 */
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

  /*
   * 매칭 · 재검 사유의 출발점 — 처음 연 값, [임시 저장] 뒤에는 그때 저장한 값(사용자 지시 2026-12-11). 이것과 다르면 고친 것이다.
   */
  const [base, setBase] = useState(() => ({
    match: [...(editing?.matchedLotIds ?? preselectedLotIds)],
    reason: editing?.reinspectionReasonCode ?? null,
  }));
  const [matched, setMatched] = useState<number[]>(base.match);
  const [judgment, setJudgment] = useState<string | null>(null);
  const [reason, setReason] = useState<string | null>(base.reason);
  const [checked, setChecked] = useState(false);
  const [formDirty, setFormDirty] = useState(false);
  const [asking, setAsking] = useState(false);
  /*
   * [임시 저장]으로 새 결과가 생기면 그 결과를 고치는 결과로 본다 — 의뢰를 다시 읽으면 「다음 순번」이 하나 늘고 방금 저장한 결과가
   * 앞 결과로 잡히므로, 순번은 연 때 것으로 묶어 둔다.
   */
  const [savedResultId, setSavedResultId] = useState<number | null>(resultId);
  const [pinnedSeqNo] = useState(seqNo);
  const latest = useRef({ matched, reason });
  latest.current = { matched, reason };
  const matchDirty =
    matched.length !== base.match.length || matched.some((id) => !base.match.includes(id));
  const drawerDirty = matchDirty || reason !== base.reason;
  const dirty = formDirty || drawerDirty;

  /* 가운데 창이라 닫힘 움직임(오른쪽으로 밀려 나가기)은 두지 않는다 — 닫히면 곧바로 LOT 스캔 칸으로 커서가 간다. */
  const requestClose = () => {
    if (dirty) setAsking(true);
    else onClose();
  };

  const lots = inspection.lots ?? [];
  const loading = resultId !== null && (full.isPending || measurements.isPending);
  const lotNoOf = (lotId: number): string =>
    lots.find((lot) => lot.lotId === lotId)?.lotNo ?? String(lotId);

  /* 이 결과가 덮는 LOT — 판정 · 매칭이 바뀔 때마다 다시 센다(서버가 정본, 어긋나면 400 문구). */
  const overridden = overriddenLotsOf({
    results: inspection.results ?? [],
    editingResultId: savedResultId,
    seqNo: pinnedSeqNo,
    matchedLotIds: matched,
    judgmentCode: judgment,
  });
  const needsReason = overridden.length > 0;
  const matchError = checked && matched.length === 0 ? t.matchRequired : null;
  const reasonError = checked && needsReason && reason === null ? t.reasonRequired : null;
  const validate = (): boolean => {
    setChecked(true);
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
        /* 제목 줄 · X 없이(사용자 지시 2026-11-16 · #274) — 닫기는 아래 [취소] · Esc. 이름은 화면 읽기용으로만. */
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
                matchField: (onMatchChange) => (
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
                ),
                setMatchedLotIds: setMatched,
                onJudgmentChange: setJudgment,
                validate,
                ready: matched.length > 0 && (!needsReason || reason !== null),
                /* 덮지 않는 결과에도 고쳐 둔 사유는 그대로 싣는다(서버가 「무시하지 않고 저장」). */
                reinspectionReasonCode: reason,
                dirty: drawerDirty,
                onCancel: requestClose,
                onSaved,
                onDraftSaved: (inspectionResultId) => {
                  setSavedResultId(inspectionResultId);
                  setBase({ match: [...latest.current.matched], reason: latest.current.reason });
                },
                ...(attachments === undefined ? {} : { attachments: attachments(matched) }),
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
