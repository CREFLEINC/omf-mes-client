import { messages } from '@omf-mes/i18n';

import { locationNameOrCode } from '../../patterns/location-label';
import { useLocationByCodeAnywhere } from '../../patterns/locations';
import { totalQtyText } from './direct';
import '../../patterns/lot-table.css';
import '../../patterns/list-box.css';

const d = messages.putaway.direct;

export interface PlacedRow {
  key: string;
  locationCode: string;
  name: string | null;
  qty: number;
  boxes: number | null;
}

const PlaceName = ({ locationCode }: { locationCode: string }) => {
  const location = useLocationByCodeAnywhere(locationCode);

  return <>{locationNameOrCode(location.data ?? { locationCode })}</>;
};

export const PlacedTable = ({ rows, uomCode }: { rows: readonly PlacedRow[]; uomCode: string }) => {
  const boxed = rows.some((row) => row.boxes !== null);

  return (
    <>
      <h3 className="putaway__candidates-title">{d.placedTitle}</h3>
      <div className="list-box">
        <table className="lot-table putaway-lots" aria-label={d.placedTitle}>
          <thead>
            <tr>
              <th scope="col" className="putaway-lots__no">
                {d.placedColumns.no}
              </th>
              <th scope="col">{d.placedColumns.location}</th>
              {boxed ? (
                <th scope="col" className="putaway-lots__qty">
                  {d.placedColumns.boxes}
                </th>
              ) : null}
              <th scope="col" className="putaway-lots__qty">
                {d.placedColumns.qty}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={row.key}>
                <td className="putaway-lots__no">{index + 1}</td>
                <td className="putaway-lots__place">
                  {row.name ?? <PlaceName locationCode={row.locationCode} />}
                </td>
                {boxed ? (
                  <td className="putaway-lots__qty">
                    {row.boxes === null ? '' : row.boxes.toLocaleString('ko-KR')}
                  </td>
                ) : null}
                <td className="putaway-lots__qty">{totalQtyText([{ qty: row.qty, uomCode }])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
};
