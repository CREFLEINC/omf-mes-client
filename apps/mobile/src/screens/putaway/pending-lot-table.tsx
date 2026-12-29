import { shortageDay, type InboundLotDetail } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { FitName } from '../../patterns/fit-name';
import { rowNumberStyle } from '../../patterns/row-number';
import {
  groupShortageOf,
  pendingSectionsOf,
  putawayProgressOf,
  type PendingLotGroup,
} from './direct';
import '../../patterns/list-box.css';

const d = messages.putaway.direct;

const qtyNumber = (qty: number): string =>
  qty.toLocaleString('ko-KR', { maximumFractionDigits: 6 });

export const PendingLotTable = ({
  groups,
  detailOf,
  onOpen,
}: {
  groups: readonly PendingLotGroup[];
  detailOf: (inboundLotId: number) => InboundLotDetail | undefined;
  onOpen: (group: PendingLotGroup) => void;
}) => {
  let no = 0;
  const hasShortage = groups.some((group) => groupShortageOf(group) !== null);

  return (
    <div className="list-box">
      <table className="putaway-table" style={rowNumberStyle(groups.length)}>
        <colgroup>
          <col className="putaway-table__col-no" />
          <col />
          {hasShortage ? <col className="putaway-table__col-date" /> : null}
          <col className="putaway-table__col-qty" />
          <col className="putaway-table__col-progress" />
        </colgroup>
        <thead>
          <tr>
            <th scope="col" className="putaway-table__no">
              {d.columns.no}
            </th>
            <th scope="col">{d.columns.item}</th>
            {hasShortage ? <th scope="col">{messages.common.shortage.date}</th> : null}
            <th scope="col" className="putaway-table__num">
              {d.columns.qty}
            </th>
            <th scope="col" className="putaway-table__num">
              {d.columns.progress}
            </th>
          </tr>
        </thead>
        {pendingSectionsOf(groups).map((section, index) => (
          <tbody key={`${String(index)}/${section.title}`}>
            <tr className="putaway-table__group">
              <th scope="colgroup" colSpan={hasShortage ? 5 : 4}>
                {section.title}
              </th>
            </tr>
            {section.groups.map((group) => {
              no += 1;
              const detail =
                group.inboundLotId === undefined ? undefined : detailOf(group.inboundLotId);
              const progress = detail === undefined ? null : putawayProgressOf(detail);
              const qty = detail?.receivedQty ?? group.lots.reduce((sum, lot) => sum + lot.qty, 0);
              const uom = detail?.uomCode ?? group.lots[0]?.uomCode ?? '';
              const shortage = groupShortageOf(group);

              return (
                <tr
                  key={group.key}
                  className="putaway-table__row"
                  onClick={() => {
                    onOpen(group);
                  }}
                >
                  <td className="putaway-table__no">{no}</td>
                  <td className="putaway-table__item">
                    <button
                      type="button"
                      className="putaway-table__open"
                      aria-label={d.open(group.itemCode, group.itemName)}
                      onClick={(event) => {
                        event.stopPropagation();
                        onOpen(group);
                      }}
                    >
                      <span className="putaway-table__code">{group.itemCode}</span>
                      <FitName
                        className="putaway-table__name"
                        text={group.itemName}
                        min={10}
                        lines={2}
                        whole
                      />
                    </button>
                  </td>
                  {hasShortage ? (
                    <td className="putaway-table__date">
                      {shortage === null ? null : shortageDay(shortage)}
                    </td>
                  ) : null}
                  <td className="putaway-table__num">
                    {qtyNumber(qty)}
                    <small>{uom}</small>
                  </td>
                  <td
                    className="putaway-table__num putaway-table__progress"
                    aria-label={
                      progress === null
                        ? undefined
                        : (progress.unit === 'BOX' ? d.progressBoxLabel : d.progressLabel)(
                            progress.done,
                            progress.total,
                          )
                    }
                  >
                    {progress === null ? '—' : d.progress(progress.done, progress.total)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        ))}
      </table>
    </div>
  );
};
