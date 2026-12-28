import { AlertBanner, Chip, Table, type Column } from '@crefle/web-ui';
import type { InspectionRequestEventForward } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { CutHint } from '../../patterns/cut-hint';
import { formatQty } from '../../patterns/package-qty';
import { PageNav } from '../../patterns/page-nav';
import { formatPlantShortDateTime } from '../../patterns/plant-time';
import { LIST_PAGE_SIZES } from '../iqc-inspection/filters';
import { useInboundLotRefs, useInspectionEvents, type InboundLotRef } from './inbound-queries';
import { judgmentStatus, judgmentText } from './result-list';

const t = messages.iqcInboundLot.history;
const tr = messages.iqcInboundLot.results;

type Summary = Record<string, unknown>;

const objectOf = (value: unknown): Summary | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Summary) : null;

const numbersOf = (value: unknown): number[] =>
  Array.isArray(value) ? value.filter((each): each is number => typeof each === 'number') : [];

const tailOf = (lotNo: string): string => lotNo.slice(-4);

export interface EventDetailContext {
  inboundLotOf: (inboundLotId: number) => InboundLotRef | undefined;
}

export type EventEssential =
  | {
      kind: 'result';
      round: number | null;
      before: string | null;
      after: string | null;
      changed: string[];
    }
  | { kind: 'judgment'; code: string | null }
  | { kind: 'reason'; text: string }
  | { kind: 'text'; text: string };

const roundOf = (summary: Summary | null): number | null =>
  typeof summary?.inspectionRound === 'number' ? summary.inspectionRound : null;

const judgmentOf = (summary: Summary | null): string | null =>
  typeof summary?.overallJudgmentCode === 'string' ? summary.overallJudgmentCode : null;

const QTY_FIELDS = ['inspectedQty', 'acceptedQty', 'rejectedQty', 'heldQty'] as const;

const lotsKeyOf = (summary: Summary): string =>
  (Array.isArray(summary.matchedLotNos) ? summary.matchedLotNos : numbersOf(summary.matchedLotIds))
    .map(String)
    .sort()
    .join('|');

const changedNamesOf = (before: Summary, after: Summary): string[] => [
  ...(QTY_FIELDS.some((field) => (before[field] ?? 0) !== (after[field] ?? 0))
    ? [t.changedNames.inspectedQty]
    : []),
  ...(lotsKeyOf(before) === lotsKeyOf(after) ? [] : [t.changedNames.matchedLots]),
];

const splitText = (row: InspectionRequestEventForward, context: EventDetailContext) => {
  const after = objectOf(row.summaryAfter);
  if (after === null) return null;
  const movedLotIds = numbersOf(after.movedLotIds);
  if (row.eventCode === 'SPLIT_OUT') {
    const to =
      typeof after.newInboundLotId === 'number'
        ? context.inboundLotOf(after.newInboundLotId)
        : undefined;
    const lotNos = movedLotIds.flatMap((lotId) => {
      const lotNo = to?.lotNoOf.get(lotId);
      return lotNo === undefined ? [] : [tailOf(lotNo)];
    });
    return t.splitOut(
      lotNos.length === movedLotIds.length && lotNos.length > 0 ? lotNos : null,
      movedLotIds.length,
      to?.inboundLotNo ?? null,
    );
  }
  const from =
    typeof after.fromInboundLotId === 'number'
      ? context.inboundLotOf(after.fromInboundLotId)
      : undefined;
  return t.splitIn(from?.inboundLotNo ?? null, movedLotIds.length);
};

const tidyDetail = (detail: string): string =>
  detail
    .replaceAll(' — ', ' · ') // ui-check-ignore: C-13 서버 이력 한 줄의 잇기 표기 정리
    .replace(/결과 (\d+)(?!건)/g, '$1차')
    .replace(/\b([1-9]\d{3,})(?= [A-Z]{1,4}\b)/g, (qty) => formatQty(Number(qty)));

const leadOf = (detail: string): string => detail.split(' — ')[0]?.trim() ?? detail; // ui-check-ignore: C-13 서버 이력 한 줄의 잇기 표기

const textOf = (value: string | null | undefined): string | null =>
  value != null && value.trim() !== '' ? value.trim() : null;

export const eventEssentialOf = (
  row: InspectionRequestEventForward,
  context: EventDetailContext,
): EventEssential => {
  const before = objectOf(row.summaryBefore);
  const after = objectOf(row.summaryAfter);
  const fallback = (): EventEssential => ({
    kind: 'text',
    text: textOf(row.detail) === null ? (textOf(row.reason) ?? '—') : tidyDetail(row.detail ?? ''),
  });

  switch (row.eventCode) {
    case 'RESULT_ADDED':
      return after === null
        ? fallback()
        : {
            kind: 'result',
            round: roundOf(after),
            before: null,
            after: judgmentOf(after),
            changed: [],
          };
    case 'RESULT_UPDATED': {
      if (before === null || after === null) return fallback();
      const was = judgmentOf(before);
      const now = judgmentOf(after);
      return {
        kind: 'result',
        round: roundOf(after) ?? roundOf(before),
        before: was === now ? null : was,
        after: now,
        changed: was === now ? changedNamesOf(before, after) : [],
      };
    }
    case 'RESULT_DELETED':
      return before === null
        ? fallback()
        : {
            kind: 'result',
            round: roundOf(before),
            before: null,
            after: judgmentOf(before),
            changed: [],
          };
    case 'CONFIRMED': {
      const code = judgmentOf(after);
      if (code !== null) return { kind: 'judgment', code };
      const lead = textOf(row.detail);
      return lead === null ? fallback() : { kind: 'text', text: leadOf(lead) };
    }
    case 'CONFIRM_CANCELLED': {
      const reason = textOf(row.reason);
      return reason === null ? { kind: 'text', text: '—' } : { kind: 'reason', text: reason };
    }
    case 'REQUESTED': {
      const detail = textOf(row.detail);
      return detail === null ? fallback() : { kind: 'text', text: leadOf(detail) };
    }
    case 'SPLIT_OUT':
    case 'SPLIT_IN': {
      const text = splitText(row, context);
      return text === null ? fallback() : { kind: 'text', text };
    }
    default: {
      const reason = textOf(row.reason);
      return reason === null ? fallback() : { kind: 'text', text: reason };
    }
  }
};

const splitPartnerIdsOf = (rows: readonly InspectionRequestEventForward[]): number[] =>
  rows.flatMap((row) => {
    if (row.eventCode !== 'SPLIT_OUT' && row.eventCode !== 'SPLIT_IN') return [];
    const after = objectOf(row.summaryAfter);
    const id = after?.newInboundLotId ?? after?.fromInboundLotId;
    return typeof id === 'number' ? [id] : [];
  });

const JudgmentChip = ({ code }: { code: string | null }) => (
  <Chip size="sm" status={judgmentStatus(code)}>
    {code === null ? t.noJudgment : judgmentText(code)}
  </Chip>
);

const DetailCell = ({ essential }: { essential: EventEssential }) => {
  if (essential.kind === 'result') {
    return (
      <span className="iqc-history-detail">
        {essential.round === null ? null : <span>{tr.seq(essential.round)}</span>}
        {essential.before === null ? null : (
          <>
            <JudgmentChip code={essential.before} />
            <span className="parts-iqc-muted">→</span>
          </>
        )}
        <JudgmentChip code={essential.after} />
        {essential.changed.length === 0 ? null : (
          <span className="parts-iqc-muted">{t.changed(essential.changed)}</span>
        )}
      </span>
    );
  }
  if (essential.kind === 'judgment') {
    return (
      <span className="iqc-history-detail">
        <JudgmentChip code={essential.code} />
      </span>
    );
  }
  if (essential.kind === 'reason') {
    return (
      <CutHint className="iqc-history-detail" text={essential.text}>
        <span className="iqc-summary-label">{t.reasonLabel}</span>
        <span className="iqc-history-text" data-cut-text>
          {essential.text}
        </span>
      </CutHint>
    );
  }
  return (
    <CutHint className="cut-hint-text" text={essential.text}>
      {essential.text}
    </CutHint>
  );
};

export const InboundHistory = ({
  inspectionRequestId,
  inboundLotNo,
}: {
  inspectionRequestId: number;
  inboundLotNo: string;
}) => {
  const events = useInspectionEvents(inspectionRequestId);
  const rows = events.data ?? [];
  const [paging, setPaging] = useState<{ page: number; size: (typeof LIST_PAGE_SIZES)[number] }>({
    page: 1,
    size: 100,
  });
  const pageRows = rows.slice((paging.page - 1) * paging.size, paging.page * paging.size);
  const inboundLots = useInboundLotRefs(splitPartnerIdsOf(rows));
  const context: EventDetailContext = { inboundLotOf: (id) => inboundLots.get(id) };
  const needsPaging = rows.length > Math.min(...LIST_PAGE_SIZES);

  const columns: Column<InspectionRequestEventForward>[] = [
    {
      key: 'when',
      header: t.columns.when,
      align: 'center',
      width: '132px',
      render: (row) => formatPlantShortDateTime(row.occurredAt) ?? row.occurredAt,
    },
    {
      key: 'what',
      header: t.columns.what,
      align: 'center',
      width: '172px',
      render: (row) => (
        <span className="iqc-history-what">{t.events[row.eventCode] ?? row.eventCode}</span>
      ),
    },
    {
      key: 'detail',
      header: t.columns.detail,
      render: (row) => <DetailCell essential={eventEssentialOf(row, context)} />,
    },
    {
      key: 'who',
      header: t.columns.who,
      width: '168px',
      align: 'center',
      render: (row) => {
        const name = row.actorName ?? '—';
        return (
          <CutHint className="cut-hint-text" text={name}>
            {name}
          </CutHint>
        );
      },
    },
  ];

  return (
    <div className="iqc-inbound-history">
      {events.isError ? (
        <AlertBanner variant="error">{t.loadFailed}</AlertBanner>
      ) : events.data === undefined ? null : events.data.length === 0 ? (
        <p className="field-note">{t.empty}</p>
      ) : (
        <>
          <div className="iqc-history-scroll">
            <Table
              density="compact"
              columns={columns}
              rows={pageRows}
              getRowId={(row, index) => `${row.occurredAt}-${String(index)}`}
              aria-label={t.title(inboundLotNo)}
            />
          </div>
          {needsPaging ? (
            <PageNav
              meta={{ page: paging.page, size: paging.size, total: rows.length }}
              sizes={LIST_PAGE_SIZES}
              buttonSize="md"
              onChangePage={(page) => setPaging((now) => ({ ...now, page }))}
              onChangeSize={(size) => setPaging({ page: 1, size })}
            />
          ) : (
            <p className="iqc-history-total">{t.total(rows.length)}</p>
          )}
        </>
      )}
    </div>
  );
};
