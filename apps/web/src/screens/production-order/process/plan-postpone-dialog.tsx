import { AlertBanner, Button, Dialog, TextArea, TextField } from '@crefle/web-ui';
import { useMutation } from '@tanstack/react-query';
import { createIdempotencyKey, type PlanPostponePreview } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { useApiClient } from '../../../patterns/api-context';
import { formatShortDate } from '../../../patterns/date-display';
import { ItemSpec } from '../../../patterns/item-spec';
import { runRequest, toApiError } from '../../../patterns/request';
import { apiErrorText } from '../release-runner';
import {
  canPostpone,
  isVersionConflict,
  keepsIdempotencyKey,
  moveChecks,
  parseWorkingDays,
  POSTPONE_REASON_MAX,
  postponeBody,
} from './plan-postpone';
import './plan-postpone-dialog.css';

const t = messages.erpWoPlanning.postpone;
const c = messages.erpWoPlanning.common;

export const PlanPostponeButton = ({
  planId,
  planNo,
  disabled,
  onDone,
}: {
  planId: number;
  planNo: string;
  disabled: boolean;
  onDone: (count: number) => Promise<void>;
}) => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="md" variant="outlined" disabled={disabled} onClick={() => setOpen(true)}>
        {t.button}
      </Button>
      {open && (
        <PlanPostponeDialog
          planId={planId}
          planNo={planNo}
          onClose={() => setOpen(false)}
          onDone={async (count) => {
            await onDone(count);
            setOpen(false);
          }}
        />
      )}
    </>
  );
};

export const PlanPostponeDialog = ({
  planId,
  planNo,
  onClose,
  onDone,
}: {
  planId: number;
  planNo: string;
  onClose: () => void;
  onDone: (count: number) => Promise<void>;
}) => {
  const { client } = useApiClient();
  const reasonId = useId();
  const [days, setDays] = useState('1');
  const [reason, setReason] = useState('');
  const [preview, setPreview] = useState<PlanPostponePreview | null>(null);
  const [previewedDays, setPreviewedDays] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [key, setKey] = useState(() => createIdempotencyKey());
  const workingDays = parseWorkingDays(days);

  const look = useMutation({
    mutationFn: (count: number) =>
      runRequest(() =>
        client.POST('/planning/production-plans/{productionPlanId}:preview-postpone', {
          params: { path: { productionPlanId: planId } },
          body: { workingDays: count },
        }),
      ),
    onSuccess: (data, count) => {
      setPreview(data);
      setKey(createIdempotencyKey());
      setPreviewedDays(count);
    },
  });

  const push = useMutation({
    mutationFn: (current: PlanPostponePreview) =>
      runRequest(() =>
        client.POST('/planning/production-plans/{productionPlanId}:postpone', {
          params: { path: { productionPlanId: planId }, header: { 'Idempotency-Key': key } },
          body: postponeBody(current, reason),
        }),
      ),
    onSuccess: async (result) => {
      await onDone(result.plans.length);
    },
    onError: (error) => {
      if (!keepsIdempotencyKey(toApiError(error))) setKey(createIdempotencyKey());
      if (isVersionConflict(toApiError(error)) && previewedDays !== null) {
        setNotice(t.versionChanged);
        push.reset();
        look.mutate(previewedDays);
      }
    },
  });

  const busy = look.isPending || push.isPending;
  const close = () => {
    if (!push.isPending) onClose();
  };
  const runPreview = () => {
    if (workingDays === null) return;
    setNotice(null);
    push.reset();
    look.mutate(workingDays);
  };
  const ready = canPostpone(preview, previewedDays, days, reason) && !busy;

  return (
    <Dialog
      open
      title={t.title(planNo)}
      className="dialog-icon-edit erp-wo-postpone-dialog"
      closeOnBackdropClick={false}
      onClose={close}
      footer={
        <>
          <Button variant="outlined" onClick={close} disabled={push.isPending}>
            {c.cancel}
          </Button>
          <Button
            loading={push.isPending}
            disabled={!ready}
            onClick={() => {
              if (preview !== null && ready) push.mutate(preview);
            }}
          >
            {t.confirm}
          </Button>
        </>
      }
    >
      <div className="erp-wo-split-content" aria-busy={busy}>
        <p className="erp-wo-postpone-intro">{t.intro}</p>
        <section className="erp-wo-split-section">
          <div className="erp-wo-postpone-conditions">
            <TextField
              containerClassName="erp-wo-split-input"
              size="md"
              label={t.days}
              required
              placeholder={t.daysPlaceholder}
              inputMode="numeric"
              value={days}
              disabled={busy}
              error={days.trim() !== '' && workingDays === null ? t.daysInvalid : undefined}
              onChange={(event) => {
                setDays(event.target.value);
                setPreview(null);
                setPreviewedDays(null);
                setNotice(null);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') runPreview();
              }}
            />
            <Button
              className="erp-wo-split-action"
              size="md"
              variant="tonal"
              disabled={busy || workingDays === null}
              onClick={runPreview}
            >
              {look.isPending ? t.previewing : t.preview}
            </Button>
          </div>
          {look.isError && (
            <AlertBanner
              variant="error"
              title={`${t.previewFailed} ${apiErrorText(toApiError(look.error))}`}
            />
          )}
        </section>
        {notice !== null && <AlertBanner variant="warning" title={notice} />}
        {preview === null ? (
          !look.isPending && <p className="erp-wo-postpone-hint">{t.previewFirst}</p>
        ) : (
          <PreviewSections preview={preview} />
        )}
        {preview !== null && preview.blockers.length === 0 && preview.plans.length > 0 && (
          <section className="erp-wo-split-section">
            <label className="field-label" htmlFor={reasonId}>
              {t.reason}
              <span className="required-mark" aria-hidden="true">
                {' *'}
              </span>
            </label>
            <TextArea
              id={reasonId}
              placeholder={t.reasonPlaceholder}
              value={reason}
              fullWidth
              rows={2}
              maxLength={POSTPONE_REASON_MAX}
              disabled={push.isPending}
              onChange={(event) => {
                setReason(event.target.value);
                setKey(createIdempotencyKey());
              }}
            />
          </section>
        )}
        {push.isError && !isVersionConflict(toApiError(push.error)) && (
          <AlertBanner variant="error" title={apiErrorText(toApiError(push.error))} />
        )}
      </div>
    </Dialog>
  );
};

const PreviewSections = ({ preview }: { preview: PlanPostponePreview }) => {
  const dueExceeded = preview.plans.some((plan) => plan.dueDateExceeded);
  const materialIssued = preview.plans.some((plan) => plan.materialIssued);
  return (
    <>
      {preview.blockers.length > 0 && (
        <AlertBanner variant="error" title={t.blocked}>
          <ul className="erp-wo-postpone-blockers">
            {preview.blockers.map((blocker, index) => (
              <li key={`${blocker.code}-${String(blocker.productionPlanId)}-${String(index)}`}>
                {blocker.message}
              </li>
            ))}
          </ul>
        </AlertBanner>
      )}
      {preview.plans.length > 0 && (
        <section className="erp-wo-split-section">
          <h3>{t.moves(preview.plans.length)}</h3>
          <div className="erp-wo-split-table-scroll">
            <table className="erp-wo-split-table erp-wo-postpone-table">
              <colgroup>
                <col style={{ width: '165px' }} />
                <col style={{ width: '145px' }} />
                <col style={{ width: '125px' }} />
                <col />
                <col style={{ width: '150px' }} />
                <col style={{ width: '165px' }} />
                <col style={{ width: '80px' }} />
                <col style={{ width: '125px' }} />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">{t.columns.planNo}</th>
                  <th scope="col">{t.columns.erpWo}</th>
                  <th scope="col">{t.columns.itemCode}</th>
                  <th scope="col">{t.columns.itemName}</th>
                  <th scope="col">{messages.common.itemSpec}</th>
                  <th scope="col">{t.columns.planDate}</th>
                  <th scope="col" className="is-number">
                    {t.columns.released}
                  </th>
                  <th scope="col">{t.columns.check}</th>
                </tr>
              </thead>
              <tbody>
                {preview.plans.map((plan) => (
                  <tr key={plan.productionPlanId}>
                    <td className="mono-cell">{plan.planNo}</td>
                    <td className="mono-cell">{plan.erpOrderNo ?? plan.productionOrderNo}</td>
                    <td data-align="start" className="mono-cell">
                      {plan.itemCode}
                    </td>
                    <td data-align="start" className="erp-wo-postpone-cut">
                      {plan.itemName}
                    </td>
                    <td data-align="start" className="erp-wo-postpone-cut">
                      <ItemSpec of={{ itemCode: plan.itemCode }} />
                    </td>
                    <td>
                      {t.dateChange(
                        formatShortDate(plan.fromDate),
                        plan.toDate === null ? t.undetermined : formatShortDate(plan.toDate),
                      )}
                    </td>
                    <td className="is-number">
                      {t.releasedCount(plan.releasedWorkOrderCount, plan.workOrderCount)}
                    </td>
                    <td className="erp-wo-postpone-check">{moveChecks(plan) || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {dueExceeded && <AlertBanner variant="warning" title={t.dueExceededNote} />}
          {materialIssued && <AlertBanner variant="warning" title={t.materialIssuedNote} />}
        </section>
      )}
      {preview.stayed.length > 0 && (
        <section className="erp-wo-split-section">
          <h3>{t.stays(preview.stayed.length)}</h3>
          <div className="erp-wo-split-table-scroll">
            <table className="erp-wo-split-table erp-wo-postpone-table">
              <colgroup>
                <col style={{ width: '165px' }} />
                <col style={{ width: '165px' }} />
                <col />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">{t.columns.planNo}</th>
                  <th scope="col">{t.columns.planDate}</th>
                  <th scope="col">{t.columns.reason}</th>
                </tr>
              </thead>
              <tbody>
                {preview.stayed.map((plan) => (
                  <tr key={plan.productionPlanId}>
                    <td className="mono-cell">{plan.planNo}</td>
                    <td>{formatShortDate(plan.planDate)}</td>
                    <td data-align="start">{t.stayReasons[plan.reasonCode] ?? plan.reasonCode}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
};
