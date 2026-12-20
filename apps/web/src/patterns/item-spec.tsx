import type { Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { HTMLAttributes } from 'react';

import { CutHint } from './cut-hint';
import type { DetailHeadCell } from './detail-head';
import { FitLine } from './fit-line';
import { type ItemRef, useItemText } from './item-text';

const EMPTY = '—';

const CutText = ({ text }: { text: string }) => (
  <CutHint className="cut-hint-text" text={text}>
    {text}
  </CutHint>
);

export const ItemName = ({ of }: { of: ItemRef }) => {
  const item = useItemText(of);
  return item === undefined ? null : <CutText text={item.name ?? EMPTY} />;
};

export const ItemSpec = ({ of }: { of: ItemRef }) => {
  const item = useItemText(of);
  return item === undefined ? null : <CutText text={item.spec ?? EMPTY} />;
};

export const ItemSpecSuffix = ({ of }: { of: ItemRef }) => {
  const spec = useItemText(of)?.spec ?? null;
  return spec === null ? null : <> · {spec}</>;
};

export const ItemNameSuffix = ({ of }: { of: ItemRef }) => {
  const name = useItemText(of)?.name ?? null;
  return name === null ? null : <> · {name}</>;
};

export const ItemNameSpec = ({ name, of }: { name: string; of: ItemRef }) => {
  const spec = useItemText(of)?.spec ?? null;
  return <FitLine text={spec === null ? name : `${name} · ${spec}`} />;
};

export interface ItemSpecEntryProps extends HTMLAttributes<HTMLDivElement> {
  of: ItemRef;
  labelClassName?: string;
}

export const ItemSpecEntry = ({ of, labelClassName, ...rest }: ItemSpecEntryProps) => (
  <div {...rest}>
    <dt className={labelClassName}>{messages.common.itemSpec}</dt>
    <dd>
      <ItemSpec of={of} />
    </dd>
  </div>
);

export const itemNameColumn = <T,>(refOf: (row: T) => ItemRef): Column<T> => ({
  key: 'itemName',
  header: messages.common.itemName,
  width: '180px',
  render: (row) => <ItemName of={refOf(row)} />,
});

export const itemSpecColumn = <T,>(
  refOf: (row: T) => ItemRef | null,
  width = '180px',
): Column<T> => ({
  key: 'itemSpec',
  header: messages.common.itemSpec,
  width,
  render: (row) => {
    const ref = refOf(row);
    return ref === null ? null : <ItemSpec of={ref} />;
  },
});

export const itemSpecCell = (ref: ItemRef): DetailHeadCell => ({
  key: 'itemSpec',
  label: messages.common.itemSpec,
  value: <ItemSpec of={ref} />,
  size: 'wide',
});
