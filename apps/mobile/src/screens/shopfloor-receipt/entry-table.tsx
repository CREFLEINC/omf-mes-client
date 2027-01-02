import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { LoadingRows } from '../../patterns/list-loading';
import { plantClock, plantMonthDay } from '../../patterns/plant-time';
import { rowNumberStyle } from '../../patterns/row-number';
import type { ReceiptFailure } from './batch';
import { LineName } from './line-name';
import type { DemandLine } from './receipt';
import type { WaitingEntry, WaitingGroup, WaitingSource } from './waiting';
import '../../patterns/list-box.css';

const t = messages.shopfloorReceipt.waiting;
const COLUMNS = 4;

export interface EntryFacts {
  no: string;
  code: string;
  more: number;
  received: number;
  scanned: number;
  lots: number | undefined;
}

export const ReceiptFailureText = ({ failure }: { failure: ReceiptFailure }) => (
  <span className="shopfloor-receipt__refused">{`${failure.name}: ${failure.reason}`}</span>
);

const progressTextsOf = (entry: WaitingEntry, { received, scanned, lots }: EntryFacts) => {
  if (entry.kind !== 'issue') return [];

  const partial = entry.partial
    ? [received === 0 || lots === undefined ? t.partial : t.partialOf(received, lots)]
    : [];

  return scanned === 0 || lots === undefined ? partial : [...partial, t.scannedOf(scanned, lots)];
};

export const EntryTable = ({
  groups,
  grouped,
  firstNo = 1,
  loading = false,
  factsOf,
  failureOf,
  lineOf,
  onOpen,
}: {
  groups: readonly WaitingGroup[];
  grouped: boolean;
  firstNo?: number;
  loading?: boolean;
  factsOf: (entry: WaitingEntry) => EntryFacts;
  failureOf: (entry: WaitingEntry) => ReceiptFailure | undefined;
  lineOf: (source: WaitingSource) => DemandLine;
  onOpen: (entry: WaitingEntry) => void;
}) => {
  const firstNoOf = new Map<string, number>();
  const nextNo = groups.reduce((before, group) => {
    firstNoOf.set(group.key, before);
    return before + group.entries.length;
  }, firstNo);

  return (
    <div className="list-box">
      <table className="shopfloor-receipt__table" style={rowNumberStyle(nextNo - 1)}>
        <colgroup>
          <col className="shopfloor-receipt__col-no" />
          <col />
          <col className="shopfloor-receipt__col-at" />
          <col className="shopfloor-receipt__col-go" />
        </colgroup>
        <thead>
          <tr>
            <th scope="col" className="shopfloor-receipt__no">
              {t.columns.no}
            </th>
            <th scope="col">{t.columns.item}</th>
            <th scope="col">{t.columns.issuedAt}</th>
            <th scope="col" aria-hidden="true" />
          </tr>
        </thead>
        {loading ? <LoadingRows label={t.loading} columns={COLUMNS} /> : null}
        {groups.map((group) => {
          const requestedOn = group.source.kind === 'request' ? group.source.requestedOn : null;
          return (
            <tbody key={group.key}>
              {grouped ? (
                <tr className="shopfloor-receipt__group">
                  <th scope="rowgroup" colSpan={COLUMNS}>
                    <span className="shopfloor-receipt__group-head">
                      <LineName line={lineOf(group.source)} />
                      <span className="shopfloor-receipt__group-meta">
                        {requestedOn === null ? null : <span>{t.requestedOn(requestedOn)}</span>}
                        <span>{t.groupCount(group.entries.length)}</span>
                      </span>
                    </span>
                  </th>
                </tr>
              ) : null}
              {group.entries.map((entry, index) => {
                const facts = factsOf(entry);
                const progress = progressTextsOf(entry, facts);
                const failure = failureOf(entry);

                return (
                  <tr
                    key={entry.key}
                    className="shopfloor-receipt__row-open"
                    onClick={() => {
                      onOpen(entry);
                    }}
                  >
                    <td className="shopfloor-receipt__no">
                      {(firstNoOf.get(group.key) ?? firstNo) + index}
                    </td>
                    <td className="shopfloor-receipt__item">
                      <button
                        type="button"
                        className="shopfloor-receipt__open"
                        aria-label={t.open(facts.no)}
                      >
                        <span className="shopfloor-receipt__code">{facts.code}</span>
                        {facts.more > 0 || progress.length > 0 ? (
                          <span className="shopfloor-receipt__name">
                            {facts.more > 0 ? <span>{t.moreItems(facts.more)}</span> : null}
                            {progress.map((text) => (
                              <span key={text} className="shopfloor-receipt__started">
                                {text}
                              </span>
                            ))}
                          </span>
                        ) : null}
                        {failure === undefined ? null : <ReceiptFailureText failure={failure} />}
                      </button>
                    </td>
                    <td className="shopfloor-receipt__at">
                      <span>{plantMonthDay(entry.at)}</span>
                      <span>{plantClock(entry.at)}</span>
                    </td>
                    <td className="shopfloor-receipt__go">
                      <Icon name="chevron_right" size={20} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          );
        })}
      </table>
    </div>
  );
};
