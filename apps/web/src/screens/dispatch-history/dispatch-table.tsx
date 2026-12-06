import { Chip, Table, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { useFitColumns } from '../../patterns/column-fit';
import { useColumnOrder } from '../../patterns/column-grip-order';
import { useColumnWidths } from '../../patterns/column-resize';
import { ListEmpty } from '../../patterns/list-empty';
import { formatPlantDateTime } from '../../patterns/plant-time';
import type { Dispatch } from './types';

const t = messages.dispatchHistory;

export interface DispatchTableProps {
  rows: Dispatch[];
  selectedId: number | null;
  eventName: (code: string) => string;
  onSelect: (notificationEventId: number) => void;
}

/** 알리지 않은 이유는 문구로 보인다 — 모르는 코드는 원문을 그대로 둔다. */
export const resultLabel = (row: Dispatch): string => {
  if (row.dispatchStatus === 'NOTIFIED') return t.results.NOTIFIED;
  const code = row.skipReasonCode ?? '';
  return t.skipped(
    code in t.skipReasons ? t.skipReasons[code as keyof typeof t.skipReasons] : code,
  );
};

/**
 * 이벤트 처리 결과 표. 행을 누르면 그 건의 Zalo 상세가 오른쪽 상세 상자에 선다(#358).
 * 고른 줄 모양 · 줄 아무 곳이나 눌러 고르기는 다른 목록 | 상세 화면과 같다(`.users-roles-row-pick` — 알림 연결 설정 · 단말 관리).
 */
export const DispatchTable = ({ rows, selectedId, eventName, onSelect }: DispatchTableProps) => {
  const columns: Column<Dispatch>[] = [
    {
      key: 'occurredAt',
      align: 'center',
      width: '150px',
      header: t.columns.occurredAt,
      render: (row) => formatPlantDateTime(row.occurredAt) ?? row.occurredAt,
    },
    {
      key: 'event',
      /* 남는 폭을 맡는다 — 좁으면 layout.css 가 이 열 몫(160px)을 남기고 표 안에서 옆으로 구른다(#424). */
      /* 이벤트 열만 왼쪽 정렬 — 다른 알림 화면의 이름 열과 같다(app.css `.notify-name-head`). 고르는 단추가 이 칸을 감싼다. */
      header: <span className="notify-name-head">{t.columns.event}</span>,
      render: (row) => (
        <button
          type="button"
          className="users-roles-row-pick"
          aria-current={row.notificationEventId === selectedId ? 'true' : undefined}
          onClick={() => onSelect(row.notificationEventId)}
        >
          {eventName(row.eventCode)}
        </button>
      ),
    },
    {
      key: 'department',
      width: '160px',
      header: t.columns.department,
      render: (row) => row.departmentName ?? '—',
    },
    {
      key: 'target',
      /* 「PK-… · 창고 이름」처럼 번호 뒤에 이름이 붙는 대상도 다 보이는 폭. */
      width: '340px',
      header: t.columns.target,
      render: (row) => row.targetLabel ?? '—',
    },
    {
      key: 'result',
      align: 'center',
      /* 「발송 생략: 보고자 알림 OFF」(가장 긴 ko 문구)가 다 들어가는 폭. */
      width: '200px',
      header: t.columns.result,
      /*
       * 열을 끌어 줄이면 칩이 글자 중간에서 잘리지 않고 말줄임으로 끝난다 — 전문은 마우스를 올리면 뜬다(#424).
       */
      render: (row) => (
        <span className="dispatch-result-chip" title={resultLabel(row)}>
          <Chip size="sm" status={row.dispatchStatus === 'NOTIFIED' ? 'success' : 'warning'}>
            {resultLabel(row)}
          </Chip>
        </span>
      ),
    },
    {
      key: 'count',
      header: t.columns.notificationCount,
      align: 'end',
      width: '88px',
      render: (row) => String(row.notificationCount),
    },
    {
      key: 'zalo',
      /* 「성공 0, 실패 0, 대기 0, 만료 0, 번호없음 0」이 다 들어가는 폭. */
      width: '300px',
      header: t.columns.zalo,
      render: ({ zalo }) =>
        t.zaloSummary(zalo.sent, zalo.failed, zalo.pending, zalo.expired, zalo.skippedNoPhone),
    },
  ];

  /*
   * 열 순서 · 폭은 사용자가 바꾸고 브라우저에 남는다(단말 관리와 같다 · #358).
   * 목록 칸보다 넓으면 열을 줄이지 않고 표 안에서 옆으로 구른다 — 줄여 맞추면 좌우 배치(1440)에서 모든 칸이
   * 말줄임으로 잘려 읽을 수 없었다(omf-all-around#424 · 좌우 배치 규칙 2026-10-26, 공지 목록과 같다).
   */
  const ordered = useColumnOrder('omf-mes:dispatch-history:columns:order', columns);
  const resizable = useColumnWidths('omf-mes:dispatch-history:columns', ordered, {
    fitContent: true,
  });
  const fit = useFitColumns(resizable.columns, { scrollX: true });

  return (
    /* 줄 아무 곳이나 눌러도 고른다 — DS 표에 줄 클릭이 없어 눌린 줄의 고르는 단추로 넘긴다(알림 연결 설정과 같다). */
    <div
      ref={fit.ref}
      className="users-roles-list inspection-queue-table notify-list-table dispatch-history-table"
      style={resizable.style}
      onClick={(event) => {
        const target = event.target;
        if (!(target instanceof Element)) return;
        if (target.closest('button, a, input, select, textarea') !== null) return;
        target
          .closest('tbody tr')
          ?.querySelector<HTMLButtonElement>('.users-roles-row-pick')
          ?.click();
      }}
    >
      <Table
        density="compact"
        columns={fit.columns}
        rows={rows}
        getRowId={(row) => String(row.notificationEventId)}
        caption={t.panes.dispatches}
        empty={<ListEmpty title={t.state.empty} description={messages.common.listEmptyHint} />}
      />
    </div>
  );
};
