import { messages } from '@omf-mes/i18n';

import { InfoTip } from './info-tip';

/** 소포장 단위로 맞춘 품목 하나 — 이름과 ⓘ 안에 넣을 안내 문장. */
export interface PackageFitNote {
  item: string;
  note: string;
}

/**
 * 요청 결과의 소포장 안내 — 맞춘 품목 이름만 늘어놓고 문장은 품목마다 ⓘ 에 둔다. 품목이 많아도 결과가 안내 문장으로
 * 길어지지 않게 한다. 결과 창은 좁아 ⓘ 옆에 띄우면 창 테두리에 잘리므로, 문장은 이 줄 전체 폭으로 줄 위에 띄운다(app.css).
 */
export const PackageFitItems = ({ notes }: { notes: readonly PackageFitNote[] }) =>
  notes.length === 0 ? null : (
    <p className="field-note package-fit-items">
      <span>{messages.packageFit.adjustedItems}</span>
      {notes.map(({ item, note }) => (
        <span key={`${item}-${note}`} className="package-fit-item">
          {item}
          <InfoTip text={note} placement="top" />
        </span>
      ))}
    </p>
  );

/**
 * 수량 옆 ⓘ — 수와 ⓘ 를 한 덩어리로 묶어 칸 정렬을 따른다. 오른쪽 정렬 칸은 ⓘ 를 수 앞에 두어 숫자 끝이 다른 줄과 맞게 한다.
 */
export const QtyWithPackageFit = ({
  qty,
  note,
  iconFirst = false,
}: {
  qty: string;
  note: string | null;
  iconFirst?: boolean;
}) =>
  note === null ? (
    <>{qty}</>
  ) : (
    <span className="qty-with-package-fit">
      {iconFirst && <InfoTip text={note} />}
      {qty}
      {!iconFirst && <InfoTip text={note} />}
    </span>
  );
