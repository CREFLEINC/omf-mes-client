import { Button, Checkbox, Dialog, Table, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import type { ProcessEntry } from './lookups';

const t = messages.terminalProcessMap;

export interface ProcessPickerDialogProps {
  /** 고를 수 있는 공정 — 이미 표에 있는 공정은 부르는 쪽이 뺀다. */
  entries: readonly ProcessEntry[];
  onClose: () => void;
  /** 고른 공정들 — 공정 목록 순서 그대로. */
  onConfirm: (entries: ProcessEntry[]) => void;
}

/**
 * 공정 추가 — 여러 공정을 한 번에 고른다(omf-all-around#402 1단계).
 *
 * ⛔ DS 에 다중 선택칸이 없다 — 새 원시 요소를 만들지 않고 `Dialog` + `Table` + `Checkbox` 로 짠다
 * (품목 고르기 창과 같은 조합).
 *
 * ⭐ 머리줄 체크는 「모두 선택 · 모두 해제」다 — 공정이 많아도 한 번에 담는다.
 * 공정코드 · 공정명은 칸을 나눈다 — 이름이 겹쳐도 코드로 가른다(사용자 지시 2026-12-09).
 */
export const ProcessPickerDialog = ({ entries, onClose, onConfirm }: ProcessPickerDialogProps) => {
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());

  const allPicked = entries.length > 0 && picked.size === entries.length;

  const toggle = (value: string): void => {
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(value)) next.delete(value);
      else next.add(value);
      return next;
    });
  };

  const columns: Column<ProcessEntry>[] = [
    {
      key: 'select',
      header: (
        <Checkbox
          aria-label={t.grid.pickAll}
          checked={allPicked}
          indeterminate={picked.size > 0 && !allPicked}
          disabled={entries.length === 0}
          onChange={() => {
            setPicked(allPicked ? new Set() : new Set(entries.map((entry) => entry.value)));
          }}
        />
      ),
      align: 'center',
      width: '64px',
      render: (entry) => (
        <Checkbox
          aria-label={entry.label}
          checked={picked.has(entry.value)}
          onChange={() => {
            toggle(entry.value);
          }}
        />
      ),
    },
    {
      key: 'code',
      header: t.grid.processCode,
      width: '160px',
      render: (entry) => entry.code,
    },
    {
      key: 'name',
      header: t.grid.processName,
      render: (entry) => entry.name,
    },
  ];

  return (
    <Dialog
      open
      title={t.grid.add}
      className="dialog-icon-add terminal-map-process-picker"
      closeOnBackdropClick={false}
      showCloseButton={false}
      onClose={onClose}
      footer={
        <>
          <span className="field-note">
            {picked.size === 0 ? t.grid.pickNeeded : t.grid.pickedCount(picked.size)}
          </span>
          <Button variant="outlined" onClick={onClose}>
            {t.terminal.cancel}
          </Button>
          <Button
            disabled={picked.size === 0}
            onClick={() => {
              onConfirm(entries.filter((entry) => picked.has(entry.value)));
            }}
          >
            {t.grid.add}
          </Button>
        </>
      }
    >
      <div className="terminal-map-process-picker-table">
        <Table
          columns={columns}
          rows={[...entries]}
          getRowId={(entry) => entry.value}
          density="compact"
        />
      </div>
    </Dialog>
  );
};
