import { Button, Checkbox, Dialog, SkeletonText, useToast } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import {
  groupPlanDefectCodes,
  useActiveDefectGroups,
  type DefectGroup,
} from '../../patterns/defect-code-groups';
import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
import { LoadErrorBanner } from '../../patterns/load-error-banner';
import { SaveErrorBanner, useMasterWrite } from '../../patterns/master';
import { planToFormValues, toPlanUpdate } from './plan-mappers';
import { planDetailPath, planKeys } from './queries';
import type { InspectionPlan } from './types';

type PlanDefectCode = components['schemas']['InspectionPlanDefectCode'];

const t = messages.inspectionStandard.defectCodes;

export interface PlanDefectCodesProps {
  plan: InspectionPlan;
  /** 기준 상세 응답의 목록 — 대분류 코드 · 상세 코드 순, 사용 중지 코드도 실린다. */
  defectCodes: readonly PlanDefectCode[];
  /** 버전 [수정] 중이면 [수정]을 감춘다 — 같은 기준 헤더를 두 쓰기가 서로 다른 잠금 토큰으로 고치지 않게. */
  canEdit: boolean;
}

/**
 * 기준의 불량코드 목록(사용자 결정 2026-12-09 · 서버 #1278) — IQC · OQC 결과 입력이 이 목록에서 불합격 사유를 고른다.
 * 목록은 버전이 아니라 기준에 붙어 확정된 버전이 있어도 바꾼다. 줄마다 대분류 | 상세 코드들.
 */
export const PlanDefectCodes = ({ plan, defectCodes, canEdit }: PlanDefectCodesProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const groups = groupPlanDefectCodes(defectCodes, false);
  const inactiveIds = new Set(
    defectCodes.filter((code) => !code.isActive).map((code) => code.defectCodeId),
  );
  const cells: DetailHeadCell[] = groups.map((group) => ({
    key: String(group.id),
    label: group.name,
    size: 'wide',
    value: group.children
      .map((child) => (inactiveIds.has(child.id) ? `${child.name}(${t.inactive})` : child.name))
      .join(' · '),
  }));

  return (
    <section className="detail-section inspection-standard-defect-codes" aria-label={t.title}>
      <div className="detail-section-head">
        <h3>{t.title}</h3>
        {defectCodes.length > 0 && (
          <span className="inspection-standard-defect-count">{t.count(defectCodes.length)}</span>
        )}
        {canEdit && (
          <Button
            variant="outlined"
            size="sm"
            className="inspection-standard-defect-edit"
            aria-label={t.editLabel}
            onClick={() => setIsOpen(true)}
          >
            {t.edit}
          </Button>
        )}
      </div>
      {cells.length === 0 ? (
        <p className="inspection-standard-defect-empty">{t.empty}</p>
      ) : (
        <DetailHead label={t.title} className="inspection-standard-defect-grid" cells={cells} />
      )}
      {isOpen && (
        <DefectCodePickerDialog
          plan={plan}
          defectCodes={defectCodes}
          onClose={() => setIsOpen(false)}
        />
      )}
    </section>
  );
};

interface DefectCodePickerDialogProps {
  plan: InspectionPlan;
  defectCodes: readonly PlanDefectCode[];
  onClose: () => void;
}

/** 대분류 머리 체크는 그 아래 상세를 모두 켜거나 끈다 — 일부만 켜졌으면 「−」. */
const DefectCodePickerDialog = ({ plan, defectCodes, onClose }: DefectCodePickerDialogProps) => {
  const { client } = useApiClient();
  const toast = useToast();
  const master = useActiveDefectGroups();
  const [picked, setPicked] = useState<ReadonlySet<number>>(
    () => new Set(defectCodes.filter((code) => code.isActive).map((code) => code.defectCodeId)),
  );
  /* 사용 중지된 코드는 창에 없다 — 이미 목록에 있던 것은 그대로 남겨 저장 때 지워지지 않게 한다. */
  const keptInactive = defectCodes
    .filter((code) => !code.isActive)
    .map((code) => code.defectCodeId);

  const write = useMasterWrite<number[], unknown>({
    request: (defectCodeIds, headers) =>
      client.PUT('/quality/inspection-plans/{inspectionPlanId}', {
        params: {
          path: { inspectionPlanId: plan.inspectionPlanId },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
        /* 수정 본문은 헤더 칸이 필수라 지금 값을 그대로 싣고 목록만 바꾼다(빠진 검사 수준은 서버가 그대로 둔다). */
        body: { ...toPlanUpdate(planToFormValues(plan)), defectCodeIds },
      }),
    etagPath: planDetailPath(plan.inspectionPlanId),
    invalidateKeys: [planKeys.all],
    knownFields: [],
    onSuccess: () => {
      toast.show({ variant: 'success', description: messages.common.saved });
      onClose();
    },
  });

  const toggle = (ids: readonly number[], on: boolean): void => {
    setPicked((current) => {
      const next = new Set(current);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  };

  const renderGroup = (group: DefectGroup) => {
    const ids = group.children.map((child) => child.id);
    const count = ids.filter((id) => picked.has(id)).length;
    return (
      <fieldset key={group.id} className="inspection-standard-defect-pick-group">
        <legend>
          <Checkbox
            checked={count === ids.length}
            indeterminate={count > 0 && count < ids.length}
            aria-label={t.pickAll(group.name)}
            onChange={() => toggle(ids, count < ids.length)}
          >
            {`${group.code} · ${group.name}`}
          </Checkbox>
        </legend>
        <div className="inspection-standard-defect-pick-items">
          {group.children.map((child) => (
            <Checkbox
              key={child.id}
              checked={picked.has(child.id)}
              onChange={() => toggle([child.id], !picked.has(child.id))}
            >
              {child.name}
            </Checkbox>
          ))}
        </div>
      </fieldset>
    );
  };

  return (
    <Dialog
      open
      size="lg"
      title={t.dialogTitle}
      className="dialog-icon-edit"
      closeOnBackdropClick={false}
      showCloseButton={false}
      onClose={onClose}
      footer={
        <>
          <span className="field-note">{t.picked(picked.size)}</span>
          <Button variant="outlined" onClick={onClose}>
            {messages.common.cancel}
          </Button>
          <Button
            disabled={master.data === undefined || write.isSaving}
            loading={write.isSaving}
            onClick={() => write.write([...picked, ...keptInactive])}
          >
            {messages.common.save}
          </Button>
        </>
      }
    >
      <SaveErrorBanner error={write.error} />
      {master.isError ? (
        <LoadErrorBanner error={master.error} onRetry={() => void master.refetch()} />
      ) : master.data === undefined ? (
        <SkeletonText lines={6} />
      ) : (
        <div className="inspection-standard-defect-pick">{master.data.map(renderGroup)}</div>
      )}
    </Dialog>
  );
};
