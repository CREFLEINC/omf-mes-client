import { IconButton, Table, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import type { ProcessRowView } from './types';

const t = messages.terminalProcessMap;

export interface ProcessGridProps {
  rows: ProcessRowView[];
  /** 공정 번호 → 그 줄의 오류 문구 */
  rowErrors: ReadonlyMap<number, string>;
  disabled: boolean;
  onRemove: (processId: number) => void;
  /** 줄의 표시 글 — 「코드 · 이름」. 주지 않으면 공정 이름. */
  labelOf?: (row: ProcessRowView) => string;
  /** 공정이 없을 때 표 안에 낼 빈 상태. */
  empty?: ReactNode;
}

/**
 * 사용 공정 표 — 공정 한 줄에 「코드 · 이름」과 [제외].
 *
 * ⭐ 1단계(omf-all-around#402) — 공정별 기능 권한 칸을 두지 않는다. 배정한 공정에서는 모든 기능을 쓴다.
 *
 * ⛔ **`List` 가 없다는 이유로 새 원시 요소를 만들지 않는다.** 조합으로 성립하므로
 * `Table density="compact"` 로 짠다(설계팀 판정: 갭 분류 `c`).
 */
export const ProcessGrid = ({
  rows,
  rowErrors,
  disabled,
  onRemove,
  labelOf = (row) => row.processName,
  empty,
}: ProcessGridProps) => {
  const columns: Column<ProcessRowView>[] = [
    {
      key: 'process',
      header: t.grid.process,
      render: (row) => {
        const error = rowErrors.get(row.processId);
        const label = labelOf(row);
        return error === undefined ? (
          label
        ) : (
          <span className="terminal-map-process-cell">
            {label}
            <span className="field-error">{error}</span>
          </span>
        );
      },
    },
    {
      key: 'remove',
      header: <span className="visually-hidden">{t.grid.manage}</span>,
      width: '64px',
      align: 'center',
      render: (row) => (
        <IconButton
          icon="delete"
          size="sm"
          variant="standard"
          disabled={disabled}
          aria-label={`${labelOf(row)} ${t.grid.remove}`}
          onClick={() => {
            onRemove(row.processId);
          }}
        />
      ),
    },
  ];

  return (
    <div className="inspection-queue-table terminal-map-matrix">
      <Table
        columns={columns}
        rows={rows}
        getRowId={(row) => String(row.processId)}
        density="compact"
        empty={empty}
      />
    </div>
  );
};
