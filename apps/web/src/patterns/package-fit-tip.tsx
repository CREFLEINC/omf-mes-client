import { messages } from '@omf-mes/i18n';

import { InfoTip } from './info-tip';

export interface PackageFitNote {
  item: string;
  note: string;
}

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
