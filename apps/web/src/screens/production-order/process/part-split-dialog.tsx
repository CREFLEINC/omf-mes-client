import './plan-sequence.css';
import './plan-parts.css';
import { AlertBanner, Button, Dialog } from '@crefle/web-ui';
import { createIdempotencyKey, type PartDistribution } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';

import { useApiClient } from '../../../patterns/api-context';
import { CutHint } from '../../../patterns/cut-hint';
import { runRequest, toApiError } from '../../../patterns/request';
import { apiErrorText, invalidateFlow } from '../release-runner';
import { durationText } from './distribution-summary';
import { plantSeconds } from './line-schedules';
import type { PartPick } from './plan-parts';
import { formatQty } from './process-model';
import { clockText, timeScaleOf } from './time-scale';

const t = messages.erpWoPlanning.partSplit;

interface Bar {
  from: number;
  to: number;
  kind: 'setup' | 'current' | 'other' | 'wait';
  label: string;
}

export const assemblyBars = (
  start: number | null,
  end: number | null,
  waits: PartDistribution['assembly']['waits'],
): Bar[] => {
  if (start === null) return [];
  const bars: Bar[] = [];
  let at = start;
  for (const wait of waits) {
    const from = plantSeconds(wait.from);
    const to = plantSeconds(wait.to);
    if (from === null || to === null) continue;
    if (from > at) bars.push({ from: at, to: from, kind: 'current', label: t.assemblyBar });
    bars.push({ from, to, kind: 'wait', label: t.waitBar });
    at = to;
  }
  if (end !== null && end > at)
    bars.push({ from: at, to: end, kind: 'current', label: t.assemblyBar });
  return bars;
};

export const lineBars = (line: PartDistribution['lines'][number]): Bar[] => {
  const setup = plantSeconds(line.setupStartAt);
  const start = plantSeconds(line.startAt);
  if (start === null) return [];
  let at = start;
  return [
    ...(setup !== null && setup < start
      ? [{ from: setup, to: start, kind: 'setup' as const, label: t.setupBar }]
      : []),
    ...line.lots.flatMap((lot) => {
      const ready = plantSeconds(lot.readyAt);
      if (ready === null) return [];
      const bar = { from: at, to: ready, kind: 'other' as const, label: formatQty(lot.qty) };
      at = ready;
      return [bar];
    }),
  ];
};

const Timetable = ({ lanes }: { lanes: { key: string; name: string; bars: Bar[] }[] }) => {
  const times = lanes.flatMap((lane) => lane.bars.flatMap((bar) => [bar.from, bar.to]));
  if (times.length === 0) return null;
  const scale = timeScaleOf(times);
  return (
    <div className="erp-wo-timetable-body">
      <div className="erp-wo-timetable-scale" aria-hidden="true">
        {scale.ticks.map((tick) => (
          <span key={tick.seconds} style={{ left: scale.at(tick.seconds) }}>
            {tick.label}
          </span>
        ))}
      </div>
      {lanes.map((lane) => (
        <div key={lane.key} className="erp-wo-timetable-lane">
          <span>{lane.name}</span>
          <div>
            {lane.bars.map((bar) => (
              <div
                key={`${bar.kind}-${bar.from}`}
                className={`erp-wo-timetable-bar is-${bar.kind}`}
                style={{ left: scale.at(bar.from), width: scale.width(bar.from, bar.to) }}
              >
                <CutHint text={bar.label}>{bar.label}</CutHint>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
};

export const PartSplitDialog = ({
  pick: { plan, part },
  lineNameOf,
  onClose,
}: {
  pick: PartPick;
  lineNameOf: (lineId: number) => string;
  onClose: () => void;
}) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const [picked, setPicked] = useState<readonly number[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const running = useRef(false);
  const none = picked?.length === 0;

  const query = (lineIds: readonly number[] | null) => ({
    queryKey: [
      'production-plans',
      'part-distribution',
      plan.productionPlanId,
      part.itemId,
      lineIds,
    ],
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: () =>
      runRequest(() =>
        client.POST('/planning/part-requirements:distribute', {
          body: {
            productionPlanId: plan.productionPlanId,
            itemId: part.itemId,
            ...(lineIds === null ? {} : { lineIds: [...lineIds] }),
          },
        }),
      ),
  });
  const automatic = useQuery<PartDistribution>({ ...query(null), enabled: picked === null });
  const chosen = useQuery<PartDistribution>({
    ...query(picked),
    enabled: picked !== null && !none,
    placeholderData: keepPreviousData,
  });
  const current = picked === null ? automatic : chosen;
  const result = none ? undefined : (current.data ?? undefined);
  const settled = result !== undefined && !current.isFetching && !current.isError;
  const lines = result?.lines ?? automatic.data?.lines ?? [];
  const isPicked = (line: PartDistribution['lines'][number]) =>
    picked === null ? line.selected : picked.includes(line.productionLineId);

  const toggle = (lineId: number) => {
    const now = lines.filter(isPicked).map((line) => line.productionLineId);
    setFailure(null);
    setPicked(
      now.includes(lineId)
        ? now.filter((id) => id !== lineId)
        : lines
            .map((line) => line.productionLineId)
            .filter((id) => id === lineId || now.includes(id)),
    );
  };

  const save = async () => {
    if (!settled || running.current) return;
    running.current = true;
    setSaving(true);
    setFailure(null);
    let saved = 0;
    try {
      for (const draft of result.drafts) {
        await runRequest(() =>
          client.POST('/planning/production-plans', {
            params: { header: { 'Idempotency-Key': createIdempotencyKey() } },
            body: draft,
          }),
        );
        saved += 1;
      }
      await invalidateFlow(queryClient);
      onClose();
    } catch (error) {
      const reason = apiErrorText(toApiError(error));
      setFailure(saved === 0 ? reason : `${t.partial(saved, result.drafts.length)} ${reason}`);
      await invalidateFlow(queryClient);
    } finally {
      running.current = false;
      setSaving(false);
    }
  };

  const close = () => {
    if (!saving) onClose();
  };
  const start = plantSeconds(plan.expectedStartAt);
  const end = clockText(result?.assembly.expectedEndAt ?? null);
  const lanes =
    result === undefined
      ? []
      : [
          {
            key: 'assembly',
            name: lineNameOf(plan.productionLineId),
            bars: assemblyBars(
              start,
              plantSeconds(result.assembly.expectedEndAt),
              result.assembly.waits,
            ),
          },
          ...result.lines
            .filter((line) => line.qty > 0)
            .map((line) => ({
              key: String(line.productionLineId),
              name: lineNameOf(line.productionLineId),
              bars: lineBars(line),
            })),
        ];
  const wait = result?.assembly.waitMinutes ?? 0;

  return (
    <Dialog
      open
      title={t.title}
      className="erp-wo-part-split-dialog"
      closeOnBackdropClick={false}
      onClose={close}
      footer={
        <>
          <Button variant="outlined" disabled={saving} onClick={close}>
            {messages.erpWoPlanning.common.cancel}
          </Button>
          <Button
            loading={saving}
            disabled={!settled || result.drafts.length === 0}
            onClick={() => void save()}
          >
            {t.save(result?.drafts.length ?? 0)}
          </Button>
        </>
      }
    >
      <div className="erp-wo-part-split" aria-busy={current.isFetching || saving}>
        <table className="erp-wo-parts-table" aria-label={t.title}>
          <tbody>
            <tr>
              <th scope="row">{t.part}</th>
              <td>{part.itemCode}</td>
              <th scope="row">{t.shortage}</th>
              <td>{`${formatQty(result?.shortageQty ?? part.shortageQty)} ${part.uomCode}`}</td>
              <th scope="row">{t.lotSize}</th>
              <td>{part.lotSize !== null && `${formatQty(part.lotSize)} ${part.uomCode}`}</td>
              <th scope="row">{t.assembly}</th>
              <td>
                {[lineNameOf(plan.productionLineId), clockText(plan.expectedStartAt)]
                  .filter(Boolean)
                  .join(', ')}
              </td>
            </tr>
          </tbody>
        </table>
        {failure !== null && <AlertBanner variant="error" title={failure} />}
        {!none && current.isError && (
          <AlertBanner
            variant="error"
            title={`${t.loadFailed} ${apiErrorText(toApiError(current.error))}`}
            action={
              <Button size="sm" variant="outlined" onClick={() => void current.refetch()}>
                {messages.erpWoPlanning.common.retry}
              </Button>
            }
          />
        )}
        {lines.length > 0 && (
          <section>
            <h3>{t.lines}</h3>
            <div className="erp-wo-parts-scroll">
              <table className="erp-wo-parts-table" aria-label={t.lines}>
                <thead>
                  <tr>
                    <th scope="col" className="is-narrow">
                      {t.pick}
                    </th>
                    <th scope="col">{t.lines}</th>
                    <th scope="col">{t.freeAt}</th>
                    <th scope="col">{t.qty}</th>
                    <th scope="col">{t.setupStart}</th>
                    <th scope="col">{t.end}</th>
                    <th scope="col">{t.note}</th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((line) => {
                    const name = lineNameOf(line.productionLineId);
                    return (
                      <tr key={line.productionLineId}>
                        <td data-align="center">
                          <input
                            type="checkbox"
                            aria-label={t.pickOf(name)}
                            checked={isPicked(line)}
                            disabled={saving}
                            onChange={() => toggle(line.productionLineId)}
                          />
                        </td>
                        <td>{name}</td>
                        <td data-align="center">{clockText(line.freeAt)}</td>
                        <td data-align="end">{formatQty(none ? 0 : line.qty)}</td>
                        <td data-align="center">{!none && clockText(line.setupStartAt)}</td>
                        <td data-align="center">{!none && clockText(line.endAt)}</td>
                        <td data-align="center">
                          {result?.unneededLineIds.includes(line.productionLineId) && t.unneeded}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}
        {(none || result !== undefined) && (
          <section>
            <div className="erp-wo-part-split-head">
              <h3>{t.timetable}</h3>
              <span
                className={`erp-wo-sequence-chip is-${none ? 'unknown' : wait > 0 ? 'over' : 'ready'}`}
              >
                {none ? t.noLine : wait > 0 ? t.wait(durationText(wait * 60)) : t.noWait}
              </span>
              {end !== '' && <span>{t.assemblyEnd(end)}</span>}
            </div>
            <Timetable lanes={lanes} />
          </section>
        )}
        {result !== undefined && (
          <div className="erp-wo-part-split-order">
            {result.orders.length > 0 && <b>{t.order}</b>}
            {result.orders.map((order) => (
              <span key={order.productionOrderId}>
                {`${order.productionOrderNo} ${formatQty(order.qty)} ${part.uomCode}`}
              </span>
            ))}
            {result.orderShortageQty > 0 && (
              <span className="erp-wo-sequence-chip is-over">
                {t.orderShort(`${formatQty(result.orderShortageQty)} ${part.uomCode}`)}
              </span>
            )}
            {result.unplacedQty > 0 && (
              <span className="erp-wo-sequence-chip is-over">
                {t.unplaced(`${formatQty(result.unplacedQty)} ${part.uomCode}`)}
              </span>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
};
