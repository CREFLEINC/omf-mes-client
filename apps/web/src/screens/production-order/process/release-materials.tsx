import './release-review.css';
import './release-materials.css';
import type { MaterialComponents } from '@omf-mes/api-client';
import { AlertBanner, Button, TextField } from '@crefle/web-ui';
import { useQueries } from '@tanstack/react-query';
import { useState } from 'react';
import { messages } from '@omf-mes/i18n';
import { useApiClient } from '../../../patterns/api-context';
import { ItemSpec } from '../../../patterns/item-spec';
import { runRequest } from '../../../patterns/request';
import type { ReleaseTarget } from '../release-runner';
import type { SectionCheck } from './release-checks';
import { AdjustableNativeTable } from './adjustable-table';
import {
  AvailabilityError,
  AvailabilityStatusCell,
  AvailableCell,
  PlannedIssueCell,
  useMaterialAvailability,
  type AvailabilityRequest,
} from './material-availability';
import { ReviewHelp } from './review-help';

const c = messages.erpWorkOrderFlow.process.release.checks;
const m = messages.erpWoAssign.materials;

export type MaterialRequirement = MaterialComponents['schemas']['WorkOrderMaterialRequirement'];
export type MaterialConfirmation = NonNullable<
  MaterialComponents['schemas']['WorkOrderRelease']['materialUomConfirmations']
>[number];
export type MaterialConfirmations = Record<number, MaterialConfirmation[]>;
const decimal = (value: string | number): [bigint, bigint] => {
  const [whole = '0', exponent = '0'] = String(value).toLowerCase().split('e');
  const fraction = whole.split('.')[1]?.length ?? 0;
  const power = Number(exponent) - fraction;
  const digits = BigInt(whole.replace('.', ''));
  return power >= 0 ? [digits * 10n ** BigInt(power), 1n] : [digits, 10n ** BigInt(-power)];
};
export const normalizedRate = (text: string): number | null => {
  if (!/^\d+(\.\d*)?$/.test(text.trim()) || !Number.isFinite(Number(text))) return null;
  const [n, d] = decimal(text.trim());
  const rounded = (n * 100000000n * 2n + d) / (d * 2n);
  const value = Number(rounded) / 1e8;
  return value > 0 && Number.isFinite(value) ? value : null;
};
export const stockQuantity = (qty: number, rate: number, scale: number): string => {
  const [q, qd] = decimal(qty),
    [r, rd] = decimal(rate);
  const unit = 10n ** BigInt(scale);
  const denominator = qd * r;
  const rounded = (q * rd * unit + denominator - 1n) / denominator;
  return scale === 0
    ? String(rounded)
    : `${rounded / unit}.${String(rounded % unit).padStart(scale, '0')}`;
};
export const editableRate = (row: MaterialRequirement) =>
  row.conversionSource === 'NONE' ||
  (row.conversionSource === 'COMMON' &&
    [row.bomUomCode, row.stockUomCode].every((code) => ['EA', 'PC'].includes(code)));
const quantityText = (value: number) =>
  value.toLocaleString(undefined, { maximumFractionDigits: 20 });
interface Choice {
  rate: string | null;
}
export const useReleaseMaterials = (targets: readonly ReleaseTarget[], enabled: boolean) => {
  const { client } = useApiClient();
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const queries = useQueries({
    queries: targets.map((target) => ({
      queryKey: ['work-orders', 'release-materials', target.workOrderId],
      enabled,
      retry: false,
      queryFn: () =>
        runRequest(() =>
          client.GET('/production/work-orders/{workOrderId}/material-requirements', {
            params: { path: { workOrderId: target.workOrderId } },
          }),
        ),
    })),
  });
  const groups = targets.map((target, index) => {
    const query = queries[index]!;
    const rows = query.data?.items ?? [];
    const signature = JSON.stringify(rows);
    return {
      target,
      query,
      rows: rows.map((row) => {
        const key = `${target.workOrderId}:${signature}:${row.bomComponentId}`;
        const choice = choices[key] ?? { rate: null };
        const rate = choice.rate === null ? row.conversionRate : normalizedRate(choice.rate);
        return {
          row,
          choice,
          rate,
          set: (patch: Partial<Choice>) =>
            setChoices((current) => ({ ...current, [key]: { ...choice, ...patch } })),
        };
      }),
    };
  });
  const availability = useMaterialAvailability(
    groups.flatMap(({ target, rows }) =>
      rows.flatMap(({ row }) => {
        const request = availabilityRequestOf(target, row);
        return request === null ? [] : [request];
      }),
    ),
  );
  const ready =
    !enabled ||
    groups.every(
      (group) =>
        group.query.isSuccess &&
        !group.query.isFetching &&
        group.rows.every(({ row, rate }) => !row.confirmationRequired || rate !== null),
    );
  const confirmations: MaterialConfirmations = Object.fromEntries(
    groups.map((group) => [
      group.target.workOrderId,
      group.rows
        .filter(({ row }) => row.confirmationRequired)
        .map(({ row, choice, rate }) => ({
          bomComponentId: row.bomComponentId,
          confirmed: rate !== null,
          ...(editableRate(row) && choice.rate !== null && rate !== null
            ? { conversionRate: rate }
            : {}),
        })),
    ]),
  );
  return { groups, ready, confirmations, availability };
};
const availabilityRequestOf = (
  target: ReleaseTarget,
  row: MaterialRequirement,
): AvailabilityRequest | null =>
  target.plantId != null && target.orderQty != null && target.orderQty > 0
    ? { plantId: target.plantId, bomComponentId: row.bomComponentId, quantity: target.orderQty }
    : null;
export type MaterialReview = ReturnType<typeof useReleaseMaterials>;

export const materialCheckOf = (
  review: MaterialReview,
  workOrderId: number,
  errorCount = 0,
): SectionCheck => {
  const group = review.groups.find((entry) => entry.target.workOrderId === workOrderId);
  if (group === undefined || group.query.isPending)
    return { state: 'pending', summary: [c.pending] };
  if (group.query.isError) return { state: 'warn', summary: [], alerts: [c.failed] };
  if (group.rows.length === 0) return { state: 'none', summary: [c.materialNone] };
  const short = group.rows.filter(({ row }) => {
    const request = availabilityRequestOf(group.target, row);
    return request !== null && review.availability.lineOf(request)?.statusCode === 'SHORT';
  }).length;
  const unconfirmed = group.rows.filter(
    ({ row, rate }) => row.confirmationRequired && rate === null,
  ).length;
  const alerts = [
    ...(short > 0 ? [c.materialShort(short)] : []),
    ...(unconfirmed > 0 ? [c.materialRate(unconfirmed)] : []),
  ];
  return {
    state: alerts.length > 0 || errorCount > 0 || review.availability.isError ? 'warn' : 'ok',
    summary: [c.materialKinds(group.rows.length)],
    alerts,
  };
};

export const ReleaseMaterials = ({
  review,
  workOrderId,
  disabled = false,
  errors = [],
  plain = false,
}: {
  review: MaterialReview;
  workOrderId?: number;
  disabled?: boolean;
  errors?: { workOrderId: number; field?: string; message: string }[];
  plain?: boolean;
}) => (
  <section aria-label={m.heading} className={plain ? 'release-materials-plain' : 'pane'}>
    {!plain && (
      <div className="section-heading-row">
        <h3 className="section-title">{m.heading}</h3>
      </div>
    )}
    {review.groups
      .filter((group) => workOrderId === undefined || group.target.workOrderId === workOrderId)
      .map(({ target, query, rows }) => (
        <section key={target.workOrderId} aria-label={m.group(target.workOrderNo)}>
          <div className="section-heading-row">
            {!plain && <h4>{target.workOrderNo}</h4>}
            {(query.isError ||
              errors.some((error) => error.workOrderId === target.workOrderId)) && (
              <Button
                variant="outlined"
                disabled={disabled || query.isFetching}
                onClick={() => void query.refetch()}
              >
                {messages.erpWoAssign.common.retry}
              </Button>
            )}
          </div>
          {query.isPending ? (
            <p role="status">{m.loading}</p>
          ) : query.isError ? (
            <AlertBanner variant="error" title={m.loadFailed} />
          ) : rows.length === 0 ? (
            <p>{m.none}</p>
          ) : (
            <>
              <AvailabilityError availability={review.availability} />
              <div className="erp-wo-table-scroll">
                <AdjustableNativeTable
                  storageKey="omf-release-materials-availability-v3"
                  className="erp-wo-final-table"
                  labels={[
                    m.columns.itemCode,
                    m.columns.itemName,
                    messages.common.itemSpec,
                    m.columns.bomQty,
                    m.columns.stockQty,
                    m.columns.availableQty,
                    m.columns.plannedIssueQty,
                    m.columns.stockStatus,
                    rows.some(({ row }) => row.confirmationRequired && editableRate(row)) ? (
                      <>
                        {m.columns.rate}
                        <span className="required-mark" aria-hidden="true">
                          {' *'}
                        </span>
                      </>
                    ) : (
                      m.columns.rate
                    ),
                  ]}
                  widths={[135, 195, 160, 110, 135, 130, 110, 90, 260]}
                >
                  <tbody>
                    {rows.map(({ row, choice, rate, set }) => (
                      <tr key={row.bomComponentId}>
                        <td>{row.itemCode}</td>
                        <td>{row.itemName}</td>
                        <td>
                          <ItemSpec of={{ itemCode: row.itemCode }} />
                        </td>
                        <td data-align="end">
                          {quantityText(row.bomQty)} {row.bomUomCode}
                        </td>
                        <td data-align="end">
                          {choice.rate !== null
                            ? rate !== null
                              ? stockQuantity(row.bomQty, rate, row.stockUomScale)
                              : '—'
                            : row.stockQty == null
                              ? '—'
                              : quantityText(row.stockQty)}{' '}
                          {row.stockUomCode}
                        </td>
                        <td data-align="end">
                          <AvailableCell
                            availability={review.availability}
                            request={availabilityRequestOf(target, row)}
                          />
                        </td>
                        <td data-align="end">
                          <PlannedIssueCell
                            availability={review.availability}
                            request={availabilityRequestOf(target, row)}
                          />
                        </td>
                        <td>
                          <AvailabilityStatusCell
                            availability={review.availability}
                            request={availabilityRequestOf(target, row)}
                          />
                        </td>
                        <td>
                          {row.conversionSource === null ? (
                            '—'
                          ) : (
                            <>
                              {row.conversionSource === 'NONE' && rate === null && (
                                <span>{m.rateMissing}</span>
                              )}
                              <div className="release-material-ratio">
                                <span>1 {row.stockUomCode} =</span>
                                {editableRate(row) ? (
                                  <div className="release-material-rate">
                                    <TextField
                                      size="sm"
                                      inputMode="decimal"
                                      aria-label={m.rateLabel(target.workOrderNo, row.itemCode)}
                                      aria-required={row.confirmationRequired || undefined}
                                      value={choice.rate ?? String(row.conversionRate ?? '')}
                                      disabled={disabled}
                                      aria-invalid={choice.rate !== null && rate === null}
                                      aria-describedby={
                                        choice.rate !== null && rate === null
                                          ? `material-rate-${target.workOrderId}-${row.bomComponentId}`
                                          : undefined
                                      }
                                      onChange={(event) => set({ rate: event.target.value })}
                                    />
                                  </div>
                                ) : (
                                  <span>
                                    {row.conversionRate == null
                                      ? ''
                                      : quantityText(row.conversionRate)}
                                  </span>
                                )}
                                <span>{row.bomUomCode}</span>
                                <ReviewHelp title={m.rateLabel(target.workOrderNo, row.itemCode)}>
                                  {choice.rate !== null && rate !== null
                                    ? m.rateHelp.entered
                                    : row.conversionSource === 'ITEM'
                                      ? m.rateHelp.item
                                      : row.conversionSource === 'COMMON'
                                        ? m.rateHelp.common
                                        : m.rateHelp.enter(row.stockUomCode, row.bomUomCode)}
                                </ReviewHelp>
                              </div>
                              {choice.rate !== null && rate === null && (
                                <span
                                  id={`material-rate-${target.workOrderId}-${row.bomComponentId}`}
                                  className="field-error release-material-error"
                                  role="alert"
                                >
                                  {choice.rate.trim() !== '' && Number(choice.rate) === 0
                                    ? m.rateZero
                                    : m.rateInvalid}
                                </span>
                              )}
                            </>
                          )}
                          {errors
                            .filter(
                              (error) =>
                                error.workOrderId === target.workOrderId &&
                                error.field?.includes(`bomComponentId=${row.bomComponentId}`),
                            )
                            .map((error, i) => (
                              <span role="alert" className="field-error" key={i}>
                                {error.message}
                              </span>
                            ))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </AdjustableNativeTable>
              </div>
            </>
          )}
        </section>
      ))}
  </section>
);
