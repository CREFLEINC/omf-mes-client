import { messages } from '@omf-mes/i18n';

import '../../patterns/list-box.css';

const t = messages.materialInput.mold;

export interface MoldLine {
  code: string;
  name: string;
  done: boolean;
}

export const MoldTable = ({ mold }: { mold: MoldLine }) => (
  <div className="list-box minput-table__box minput-table__box--mold">
    <table className="minput-table minput-table--needs">
      <colgroup>
        <col />
        <col className="minput-table__col-short" />
      </colgroup>
      <thead>
        <tr>
          <th scope="col">{t.title}</th>
          <th scope="col" className="minput-table__num">
            {t.state}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr data-done={mold.done}>
          <td className="minput-table__item">
            <span className="minput-table__code">{mold.code}</span>
            <span className="minput-table__name">{mold.name}</span>
          </td>
          <td className="minput-table__num">
            <span className="minput-table__short">{mold.done ? t.mounted : t.toScan}</span>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
);
