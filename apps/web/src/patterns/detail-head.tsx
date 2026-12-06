import type { CSSProperties, ReactNode } from 'react';

/**
 * 상세 머리 격자 표 — 이름표 | 값 짝을 상자 폭에 따라 세 짝 · 두 짝 · 한 짝씩 놓는다(입고 관리 · 입하/입고 작업 기록 상세와 같은
 * 생김새 `.bom-parent-grid`, 사용자 지시 2026-12-06 「검사 조회·판정 상세를 입고 관리 상세처럼」).
 *
 * 칸 크기:
 * - 보통 — 한 짝.
 * - `wide` — 세 짝 폭에서 두 짝, 두 짝 폭에서 한 줄 전체(품목명처럼 긴 값).
 * - `row` — 늘 한 줄 전체(검사 기준 + [기준 조회]처럼 단추가 붙는 값, 여러 LOT 번호).
 *
 * **빈칸을 남기지 않는다.** 줄이 다 차기 전에 다음 칸이 넘어가면(또는 마지막 칸이면) 그 줄의 마지막 칸이 남은 폭까지 늘어난다 —
 * 세 짝 · 두 짝 배치를 따로 셈해 CSS 변수(`--head-span-3` · `--head-span-2`)로 넘긴다(app.css `.detail-head`).
 */
export interface DetailHeadCell {
  key: string;
  label: string;
  value: ReactNode;
  size?: 'wide' | 'row';
  /** 품목코드처럼 목록의 코드 칸과 같이 굵게. 식별 번호(LOT · 의뢰 번호)는 굵게 하지 않는다. */
  code?: boolean;
  /** 값 칸(dd)에 덧붙일 클래스 — 값 옆에 단추가 붙는 칸 등. */
  valueClassName?: string;
}

export interface DetailHeadProps {
  /** 표의 접근 이름(화면에는 보이지 않는다). */
  label: string;
  cells: readonly DetailHeadCell[];
  className?: string;
}

const preferredSpan = (cell: DetailHeadCell, columns: number): number =>
  cell.size === 'row' ? columns : cell.size === 'wide' ? Math.min(2, columns) : 1;

/**
 * 칸마다 차지할 폭 — 격자의 기본 배치(앞으로만 채운다)를 흉내 내어, 다음 칸이 이 줄에 들지 않거나 마지막 칸이면 이 칸을 줄 끝까지
 * 늘린다. 두 짝 폭에서 `wide` 는 한 줄 전체다.
 */
export const headSpans = (cells: readonly DetailHeadCell[], columns: number): number[] => {
  const wanted = cells.map((cell) =>
    columns === 2 && cell.size === 'wide' ? 2 : preferredSpan(cell, columns),
  );
  const spans = [...wanted];
  let used = 0;
  wanted.forEach((span, index) => {
    if (used + span > columns) used = 0;
    used += span;
    const next = wanted[index + 1];
    if (next === undefined || used + next > columns) {
      spans[index] = span + (columns - used);
      used = 0;
    }
  });
  return spans;
};

export const DetailHead = ({ label, cells, className }: DetailHeadProps) => {
  const spans3 = headSpans(cells, 3);
  const spans2 = headSpans(cells, 2);
  return (
    <div className={`bom-parent-box detail-head${className === undefined ? '' : ` ${className}`}`}>
      <dl className="bom-parent-grid" aria-label={label}>
        {cells.map((cell, index) => (
          <div
            key={cell.key}
            style={
              {
                '--head-span-3': spans3[index],
                '--head-span-2': spans2[index],
              } as CSSProperties
            }
          >
            <dt>{cell.label}</dt>
            <dd
              className={
                [cell.code === true ? 'bom-tree-code' : '', cell.valueClassName ?? '']
                  .filter(Boolean)
                  .join(' ') || undefined
              }
            >
              {cell.value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
};
