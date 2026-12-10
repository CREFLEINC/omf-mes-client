import { messages } from '@omf-mes/i18n';

import { InfoTip } from './info-tip';

/** 소포장 단위로 맞춘 품목 하나 — 이름과 ⓘ 안에 넣을 안내 문장. */
export interface PackageFitNote {
  item: string;
  note: string;
}

/**
 * 요청 결과의 소포장 안내 — 맞춘 품목 이름만 늘어놓고 문장은 품목마다 ⓘ 에 둔다(사용자 지시 2026-12-10).
 * 품목이 많아도 결과 창이 안내 문장으로 길어지지 않게 한다.
 */
export const PackageFitItems = ({ notes }: { notes: readonly PackageFitNote[] }) =>
  notes.length === 0 ? null : (
    <p className="field-note package-fit-items">
      <span>{messages.packageFit.adjustedItems}</span>
      {notes.map(({ item, note }) => (
        <span key={`${item}-${note}`} className="package-fit-item">
          {item}
          <InfoTip text={note} />
        </span>
      ))}
    </p>
  );

/** 수량 옆 ⓘ — 수량 칸 정렬을 지키도록 수와 ⓘ 를 한 덩어리로 묶는다. */
export const QtyWithPackageFit = ({ qty, note }: { qty: string; note: string | null }) =>
  note === null ? (
    <>{qty}</>
  ) : (
    <span className="qty-with-package-fit">
      {qty}
      <InfoTip text={note} />
    </span>
  );
