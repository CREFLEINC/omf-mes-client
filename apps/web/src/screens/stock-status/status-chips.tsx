import type { ChipStatus } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { CountChip } from '../../patterns/count-chip';
import type { StockCodeNames } from './code-names';
import { inventoryTone, qualityTone } from './code-tone';

const t = messages.stockStatus;

interface ChipGroupProps {
  label: string;
  codes: readonly string[];
  /** 걸린 코드. 고르지 않았으면 빈 문자열. */
  selected: string;
  nameOf: (code: string) => string;
  toneOf: (code: string) => ChipStatus;
  onSelect: (code: string) => void;
}

/**
 * 한 상태 묶음의 칩 — 「전체」 + 코드마다 하나. 고른 칩을 다시 누르면 「전체」로 돌아간다.
 * 걸린 코드가 목록에 없어도(사용 중지 등) 칩을 남긴다 — 풀 수단이 사라지면 안 된다.
 */
const ChipGroup = ({ label, codes, selected, nameOf, toneOf, onSelect }: ChipGroupProps) => {
  const shown = selected === '' || codes.includes(selected) ? codes : [...codes, selected];

  return (
    <div className="stock-status-status-group" role="group" aria-label={label}>
      <span className="stock-status-status-label">{label}</span>
      <CountChip
        tone="idle"
        label={t.filters.all}
        selected={selected === ''}
        onSelect={() => {
          onSelect('');
        }}
      />
      {shown.map((code) => (
        <CountChip
          key={code}
          tone={toneOf(code)}
          label={nameOf(code)}
          selected={code === selected}
          onSelect={() => {
            onSelect(code === selected ? '' : code);
          }}
        />
      ))}
    </div>
  );
};

/**
 * 목록 위 상태 칩(사용자 지시 2026-12-02) — 품질 상태 · 재고 상태를 누르면 그 상태로 바로 조회한다. 조건 줄의 같은 칸과
 * 같은 조건(`qualityStatus` · `inventoryStatus`)이라 둘 중 어디서 바꿔도 같다. 색은 표의 상태 칩과 같다.
 */
export const StatusChips = ({
  codes,
  codeNames,
  qualityStatus,
  inventoryStatus,
  onChange,
}: {
  codes: { quality: readonly string[]; inventory: readonly string[] };
  codeNames: StockCodeNames;
  qualityStatus: string;
  inventoryStatus: string;
  onChange: (next: { qualityStatus?: string; inventoryStatus?: string }) => void;
}) => (
  <div className="stock-status-status-chips">
    <ChipGroup
      label={t.fields.qualityStatus}
      codes={codes.quality}
      selected={qualityStatus}
      nameOf={codeNames.quality}
      toneOf={qualityTone}
      onSelect={(code) => {
        onChange({ qualityStatus: code });
      }}
    />
    <ChipGroup
      label={t.fields.inventoryStatus}
      codes={codes.inventory}
      selected={inventoryStatus}
      nameOf={codeNames.inventory}
      toneOf={inventoryTone}
      onSelect={(code) => {
        onChange({ inventoryStatus: code });
      }}
    />
  </div>
);
