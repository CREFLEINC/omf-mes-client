import { AlertBanner, Button, TextField, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { LoadErrorAlert } from '../../patterns/load-error-banner';
import { toApiError } from '../../patterns/request';
import { returnPlanLabel } from '../disposition-decision/disposition-codes';
import type { ReplacementCandidate, WorkRecordDetail } from './forward-contract';
import { classifyFailure, saveReplacements } from './mutations';
import { invalidateInboundSiblings, useReplacementCandidates, workRecordKeys } from './queries';
import { checkReplacements, formatQty, parseQty } from './types';

const t = messages.inboundWorkRecord;
const tr = t.replacement;
const EMPTY = messages.common.reference.empty;

interface Row {
  goodsIssueId: number;
  goodsIssueNo: string;
  returnPlanCode: string | null;
  nonconformanceNo: string | null;
  qty: number;
  auto: boolean;
  withoutPo: boolean;
  candidate?: ReplacementCandidate;
}

type Banner = { text: string; reload: boolean } | null;

const serverText = (cause: unknown): string | null => {
  const error = toApiError(cause);
  if (error.kind !== 'validation') return null;
  const text = [...new Set(error.errors.map((item) => item.message))].join(' ');
  return text === '' ? null : text;
};

const failureBanner = (cause: unknown): Banner => {
  switch (classifyFailure(cause).kind) {
    case 'conflict':
      return { text: t.errors.conflict, reload: true };
    case 'stateLocked':
      return { text: t.errors.stateLocked, reload: true };
    case 'finalized':
      return { text: tr.finalizedLocked, reload: true };
    default:
      return { text: serverText(cause) ?? tr.saveFailed, reload: false };
  }
};

export const ReplacementSection = ({
  detail,
  editLocked,
  onEditingChange,
}: {
  detail: WorkRecordDetail;
  editLocked: boolean;
  onEditingChange: (editing: boolean) => void;
}) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [values, setValues] = useState<Record<number, string> | null>(null);
  const [banner, setBanner] = useState<Banner>(null);
  const [saving, setSaving] = useState(false);

  const links = detail.replacements;
  const editable = detail.statusCode === 'RECEIVED' && detail.erpSendModeCode === 'ON_FINALIZE';
  const candidates = useReplacementCandidates(detail.inboundLotId, links !== undefined && editable);

  if (links === undefined) return null;
  const choices = candidates.data ?? [];
  if (links.length === 0 && choices.length === 0 && !candidates.isError) return null;

  const setEditing = (next: Record<number, string> | null): void => {
    setValues(next);
    setBanner(null);
    onEditingChange(next !== null);
  };

  const refresh = (): void => {
    void queryClient.invalidateQueries({
      queryKey: workRecordKeys.replacementCandidates(detail.inboundLotId),
    });
    void queryClient.invalidateQueries({
      queryKey: workRecordKeys.candidates(detail.inboundLotId),
    });
    void queryClient.invalidateQueries({ queryKey: workRecordKeys.lists });
  };

  const reload = (): void => {
    setEditing(null);
    void queryClient.invalidateQueries({ queryKey: workRecordKeys.detail(detail.inboundLotId) });
    refresh();
  };

  const autoIds = new Set(links.filter((link) => link.auto).map((link) => link.goodsIssueId));
  const rows: Row[] =
    values === null
      ? links
      : choices.map((candidate) => ({
          goodsIssueId: candidate.goodsIssueId,
          goodsIssueNo: candidate.goodsIssueNo,
          returnPlanCode: candidate.returnPlanCode,
          nonconformanceNo: candidate.nonconformanceNo,
          qty: candidate.thisLotQty,
          auto: autoIds.has(candidate.goodsIssueId),
          withoutPo: candidate.withoutPo,
          candidate,
        }));
  const errors = values === null ? [] : checkReplacements(choices, values, detail);
  const badRows = new Set(errors.map((error) => error.goodsIssueId));

  const save = async (): Promise<void> => {
    if (values === null || errors.length > 0) return;
    setSaving(true);
    setBanner(null);
    try {
      const saved = await saveReplacements(
        client,
        detail.inboundLotId,
        detail.versionNo,
        choices.map((candidate) => ({
          goodsIssueId: candidate.goodsIssueId,
          qty: parseQty(values[candidate.goodsIssueId] ?? '0'),
        })),
      );
      queryClient.setQueryData(workRecordKeys.detail(detail.inboundLotId), saved);
      refresh();
      invalidateInboundSiblings(queryClient);
      toast.show({ variant: 'success', description: tr.saved(detail.inboundLotNo) });
      setEditing(null);
    } catch (cause) {
      setBanner(failureBanner(cause));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="iwr-section" aria-label={tr.title}>
      <div className="iwr-section-head">
        <h3 className="iwr-section-title">{tr.title}</h3>
        {editable && values === null && choices.length > 0 && (
          <span className="iwr-section-actions">
            <Button
              variant="outlined"
              size="sm"
              disabled={editLocked}
              onClick={() =>
                setEditing(
                  Object.fromEntries(
                    choices.map((candidate) => [
                      candidate.goodsIssueId,
                      String(candidate.thisLotQty),
                    ]),
                  ),
                )
              }
            >
              {tr.edit}
            </Button>
          </span>
        )}
      </div>
      {candidates.isError && (
        <LoadErrorAlert error={candidates.error} onRetry={() => void candidates.refetch()} />
      )}
      {rows.length === 0 ? (
        <p className="field-note">{tr.empty}</p>
      ) : (
        <div className="iwr-table-scroll">
          <table className="iwr-table iwr-match-table" aria-label={tr.title}>
            <thead>
              <tr>
                <th scope="col">{tr.columns.goodsIssueNo}</th>
                <th scope="col">{tr.columns.returnPlan}</th>
                {values === null && <th scope="col">{tr.columns.nonconformanceNo}</th>}
                {values !== null && (
                  <th scope="col" className="is-number">
                    {tr.columns.maxQty}
                  </th>
                )}
                <th scope="col" className="is-number">
                  {tr.columns.qty}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={row.goodsIssueId}
                  data-invalid={badRows.has(row.goodsIssueId) ? true : undefined}
                >
                  <td className="iwr-line-cell">
                    <span className="iwr-code">{row.goodsIssueNo}</span>
                    {row.auto && (
                      <>
                        {' '}
                        <span className="iwr-line-tag">{tr.auto}</span>
                      </>
                    )}
                    {row.withoutPo && (
                      <>
                        {' '}
                        <span className="iwr-line-tag">{tr.withoutPo}</span>
                      </>
                    )}
                  </td>
                  <td data-align="center">{returnPlanLabel(row.returnPlanCode) ?? EMPTY}</td>
                  {values === null && <td>{row.nonconformanceNo ?? EMPTY}</td>}
                  {row.candidate !== undefined && (
                    <td className="is-number" data-align="end">
                      {formatQty(row.candidate.maxQty)}
                    </td>
                  )}
                  <td className="is-number" data-align="end">
                    {values === null ? (
                      <>
                        {formatQty(row.qty)} <span className="iwr-unit">{detail.uomCode}</span>
                      </>
                    ) : (
                      <TextField
                        size="sm"
                        className="iwr-qty-input"
                        aria-label={tr.qtyLabel(row.goodsIssueNo)}
                        inputMode="decimal"
                        aria-invalid={badRows.has(row.goodsIssueId) ? true : undefined}
                        value={values[row.goodsIssueId] ?? ''}
                        disabled={saving}
                        onChange={(event) => {
                          setBanner(null);
                          setValues({ ...values, [row.goodsIssueId]: event.target.value });
                        }}
                      />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {values !== null && (
        <>
          {errors.length > 0 && (
            <AlertBanner variant="error" title={t.editor.errorsTitle}>
              <ul className="iwr-errors">
                {errors.map((error) => (
                  <li key={error.text}>{error.text}</li>
                ))}
              </ul>
            </AlertBanner>
          )}
          {banner !== null && (
            <AlertBanner
              variant="warning"
              action={
                banner.reload ? (
                  <Button variant="text" size="sm" onClick={reload}>
                    {t.errors.reload}
                  </Button>
                ) : undefined
              }
            >
              {banner.text}
            </AlertBanner>
          )}
          <div className="iwr-editor-actions">
            <Button variant="outlined" disabled={saving} onClick={() => setEditing(null)}>
              {t.editor.cancel}
            </Button>
            <Button disabled={errors.length > 0} loading={saving} onClick={() => void save()}>
              {tr.save}
            </Button>
          </div>
        </>
      )}
    </section>
  );
};
