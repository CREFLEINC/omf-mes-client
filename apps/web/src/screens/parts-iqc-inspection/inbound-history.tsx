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

/** 자재 관리 LOT 번호는 끝 4자리로 — 서버 이력 한 줄과 같은 줄임(「0003, 0004 → IL-…」). */
const tailOf = (lotNo: string): string => lotNo.slice(-4);

/** 「내용」을 그리는 데 쓰는 것 — 분리 상대 입하 LOT. */
export interface EventDetailContext {
  inboundLotOf: (inboundLotId: number) => InboundLotRef | undefined;
}

/**
 * 「상세 내용」에 남기는 것 — 작업 유형마다 꼭 필요한 한 가지(사용자 결정 2026-11-30 시안 A).
 *   - result — 결과 기록 · 수정 · 삭제: 회차와 판정. 수정으로 판정이 바뀌면 전(`before`) → 후(`after`), 판정이 그대로면
 *     바뀐 항목 이름(`changed`).
 *   - judgment — 판정 확정: 종합 판정.
 *   - reason — 판정 확정 취소: 사유.
 *   - text — 그 밖: 의뢰가 생긴 까닭 · 분리(옮긴 LOT → 상대 입하 LOT) · 생략 등의 사유.
 * 검사 수량 · 판정별 수량 · 매칭 LOT · 부적합 번호 · LOT 개수는 싣지 않는다 — 상세 정보 탭이 보인다.
 */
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

/** 수량 칸 — 하나라도 다르면 「검사 수량」이 바뀐 것이다. */
const QTY_FIELDS = ['inspectedQty', 'acceptedQty', 'rejectedQty', 'heldQty'] as const;

const lotsKeyOf = (summary: Summary): string =>
  (Array.isArray(summary.matchedLotNos) ? summary.matchedLotNos : numbersOf(summary.matchedLotIds))
    .map(String)
    .sort()
    .join('|');

/** 결과 수정에서 판정 말고 바뀐 것의 이름 — 판정이 그대로일 때 무엇을 고쳤는지 알린다. */
const changedNamesOf = (before: Summary, after: Summary): string[] => [
  ...(QTY_FIELDS.some((field) => (before[field] ?? 0) !== (after[field] ?? 0))
    ? [t.changedNames.inspectedQty]
    : []),
  ...(lotsKeyOf(before) === lotsKeyOf(after) ? [] : [t.changedNames.matchedLots]),
];

/** 분리 — 떠난 쪽 「0003, 0004 → IL-…」, 생긴 쪽 「IL-… 에서 자재 관리 LOT n개」. 상대 번호를 못 읽으면 개수로. */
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

/**
 * 서버가 만든 한 줄을 표에 맞게 다듬는다(사용자 시안 2026-11-16 · #274) — 「—」 잇기를 「·」로, 단위 앞 수량에 천 단위 쉼표.
 * 글자만 바꾼다(값은 그대로). 0 으로 시작하는 번호(LOT 끝 마디 등)는 건드리지 않는다. 요약이 없어 서버 한 줄을 그대로
 * 보일 때만 쓴다.
 */
const tidyDetail = (detail: string): string =>
  detail
    .replaceAll(' — ', ' · ') // ui-check-ignore: C-13 서버 이력 한 줄의 잇기 표기 정리
    .replace(/결과 (\d+)(?!건)/g, '$1회차') // 「결과 n」 → 「n회차」(사용자 지시 2026-11-16)
    .replace(/\b([1-9]\d{3,})(?= [A-Z]{1,4}\b)/g, (qty) => formatQty(Number(qty)));

/** 서버 한 줄의 앞머리 — 「입하 마감 — 자재 관리 LOT 1개 · 50,000 EA」에서 「입하 마감」. */
const leadOf = (detail: string): string => detail.split(' — ')[0]?.trim() ?? detail; // ui-check-ignore: C-13 서버 이력 한 줄의 잇기 표기

const textOf = (value: string | null | undefined): string | null =>
  value != null && value.trim() !== '' ? value.trim() : null;

/**
 * 「상세 내용」 칸에 남길 것을 고른다. 요약(`summaryBefore` · `summaryAfter`)이 있으면 그것으로, 없으면 서버가 만든 한 줄
 * (옛 이력)이나 사유로, 그것도 없으면 「—」(빈 칸 없음 · G2 M4).
 */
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
      /* 검사 생략 · 재작업으로 다시 열림 · 마감 취소로 의뢰 취소 — 사유가 곧 내용이다. */
      const reason = textOf(row.reason);
      return reason === null ? fallback() : { kind: 'text', text: reason };
    }
  }
};

/** 분리 줄이 가리키는 상대 입하 LOT id. */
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

/** 「상세 내용」 칸 — 한 줄. 판정은 칩으로, 긴 글(사유 · 분리)은 말줄임하고 커서를 두면 전체가 뜬다. */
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

/**
 * 작업 이력 탭(사용자 결정 2026-11-30 시안 A 「표 정리」) — 결과 기록 · 수정 · 삭제, 판정 확정 · 취소, 분리를 언제 · 무엇을 ·
 * 누가 했는지. 열은 일시 · 작업 유형 · 상세 내용 · 작업자 순이고, 일시 · 작업 유형 · 작업자는 정한 폭, 남는 폭은 상세 내용이
 * 가진다. 칸 값은 모두 한 줄 — 상세가 좁으면 이 화면의 다른 표처럼 옆으로 구른다. 쪽 넘김 줄은 한 쪽을 넘을 때만 둔다.
 */
export const InboundHistory = ({
  inspectionRequestId,
  inboundLotNo,
}: {
  inspectionRequestId: number;
  inboundLotNo: string;
}) => {
  const events = useInspectionEvents(inspectionRequestId);
  const rows = events.data ?? [];
  /* 쪽 넘김 — 목록 화면과 같은 아래 줄(사용자 지시 2026-11-16 · #274). 이력은 한 번에 다 받으므로 화면에서 자른다. */
  const [paging, setPaging] = useState<{ page: number; size: (typeof LIST_PAGE_SIZES)[number] }>({
    page: 1,
    size: 20,
  });
  const pageRows = rows.slice((paging.page - 1) * paging.size, paging.page * paging.size);
  const inboundLots = useInboundLotRefs(splitPartnerIdsOf(rows));
  const context: EventDetailContext = { inboundLotOf: (id) => inboundLots.get(id) };
  /* 가장 작은 쪽 크기를 넘지 않으면 쪽 넘김 줄 없이 건수만 보인다. */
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
    /* 「작업 이력」 탭 본문(사용자 지시 2026-11-16 · omf-all-around#274) — 종전에는 오른쪽 창으로 떴다. */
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
