import { EmptyState, Icon } from '@crefle/web-ui';
import { Fragment, type ReactNode } from 'react';

import { InfoTip } from '../../patterns/info-tip';

export const DetailBlock = ({
  title,
  hideTitle = false,
  titleInfo,
  actions,
  divided = false,
  children,
}: {
  title: string;
  hideTitle?: boolean;
  titleInfo?: string;
  actions?: ReactNode;
  divided?: boolean;
  children: ReactNode;
}) => (
  <section
    className={divided ? 'stock-status-detail-block is-divided' : 'stock-status-detail-block'}
    aria-label={title}
  >
    {!hideTitle && (
      <div className="stock-status-detail-head">
        {titleInfo === undefined ? (
          <h3 className="stock-status-detail-title">{title}</h3>
        ) : (
          <span className="info-label">
            <h3 className="stock-status-detail-title">{title}</h3>
            <InfoTip text={titleInfo} />
          </span>
        )}
        {actions}
      </div>
    )}
    {children}
  </section>
);

export interface InfoItem {
  key: string;
  label: string;
  value: ReactNode;
  wide?: boolean;
  breakBefore?: boolean;
}

export const InfoTable = ({
  label,
  items,
  inline = false,
  pairsPerRow = 2,
}: {
  label: string;
  items: InfoItem[];
  inline?: boolean;
  pairsPerRow?: number;
}) => {
  if (inline) {
    return (
      <div role="group" aria-label={label}>
        <table className="stock-status-info-table">
          <colgroup>
            {items.map((item) => (
              <Fragment key={item.key}>
                <col className="stock-status-info-label-col" />
                <col />
              </Fragment>
            ))}
          </colgroup>
          <tbody>
            <tr>
              {items.map((item) => (
                <InfoPair key={item.key} item={item} colSpan={1} />
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    );
  }

  const rows: InfoItem[][] = [];
  for (const item of items) {
    const last = rows.at(-1);
    if (
      item.wide === true ||
      item.breakBefore === true ||
      last === undefined ||
      last.length === pairsPerRow ||
      last[0]?.wide === true
    ) {
      rows.push([item]);
    } else {
      last.push(item);
    }
  }

  return (
    <div role="group" aria-label={label}>
      <table className="stock-status-info-table">
        <colgroup>
          {Array.from({ length: pairsPerRow }, (_, index) => (
            <Fragment key={index}>
              <col className="stock-status-info-label-col" />
              <col />
            </Fragment>
          ))}
        </colgroup>
        <tbody>
          {rows.map((row) => (
            <tr key={row.map((item) => item.key).join('-')}>
              {row.map((item, index) => (
                <InfoPair
                  key={item.key}
                  item={item}
                  colSpan={index === row.length - 1 ? (pairsPerRow - row.length) * 2 + 1 : 1}
                />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

const InfoPair = ({ item, colSpan }: { item: InfoItem; colSpan: number }) => (
  <>
    <th scope="row">{item.label}</th>
    <td colSpan={colSpan > 1 ? colSpan : undefined}>{item.value}</td>
  </>
);

export const PickEmpty = ({ title, description }: { title: string; description: string }) => (
  <EmptyState
    size="sm"
    className="users-roles-pick-empty"
    icon={
      <span className="inspection-standard-empty-icon">
        <Icon name="inventory_2" size={20} />
      </span>
    }
    title={title}
    description={description}
  />
);
