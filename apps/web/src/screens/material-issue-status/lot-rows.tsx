import { AlertBanner, Chip } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import type {
  MaterialIssueCompletion,
  MaterialIssueRequestLineView,
  MaterialIssueRequestView,
} from './api-types';
import { formatQty, plantMinute } from './status';

const t = messages.materialIssueStatus.detail.wholeLot;

export const isIssued = (request: MaterialIssueRequestView): boolean =>
  request.completion !== undefined && request.completion !== null
    ? true
    : request.displayStatus === 'DONE';

export const issueQtyOf = (line: MaterialIssueRequestLineView, issued: boolean): number =>
  issued ? line.issuedQty : (line.plannedIssueQty ?? 0);

export const LotRows = ({
  line,
  picking,
  qtyColumn,
  columns,
  locationText,
}: {
  line: MaterialIssueRequestLineView;
  picking: boolean;
  qtyColumn: number;
  columns: number;
  locationText: (code: string, aliasName: string | null | undefined) => string;
}) => (
  <>
    {(line.lots ?? []).map((lot) => (
      <tr
        key={`${lot.lotNo}-${lot.locationCode ?? ''}`}
        className="material-issue-status-lot"
        aria-label={t.lotRowLabel(lot.lotNo)}
      >
        <td colSpan={2}>
          <span className="material-issue-status-lot-name">
            <span className="material-issue-status-code">{lot.lotNo}</span>
          </span>
        </td>
        <td>
          {lot.locationCode === undefined || lot.locationCode === null
            ? ''
            : locationText(lot.locationCode, lot.locationAliasName)}
        </td>
        {Array.from({ length: columns - 3 }, (_, index) => {
          const column = index + 3;
          if (column === qtyColumn)
            return (
              <td key={column} data-align="end">
                {formatQty(lot.qty)}
              </td>
            );
          if (column === columns - 1) {
            return (
              <td key={column}>
                {lot.issued ? (
                  <Chip size="sm" status="success">
                    {t.issuedChip}
                  </Chip>
                ) : picking ? (
                  <Chip size="sm" status="info">
                    {t.pickedChip}
                  </Chip>
                ) : null}
              </td>
            );
          }
          return <td key={column} />;
        })}
      </tr>
    ))}
  </>
);

export const CompletionBand = ({ completion }: { completion: MaterialIssueCompletion }) => {
  const worker = completion.workerName ?? completion.completedByName ?? '';
  const parts = [
    t.completionAction[completion.modeCode],
    t.completionWorker(worker, completion.terminalCode ?? ''),
    plantMinute(completion.completedAt),
    ...(completion.goodsIssueNo === undefined || completion.goodsIssueNo === null
      ? []
      : [completion.goodsIssueNo]),
  ];

  return (
    <AlertBanner
      variant={completion.modeCode === 'UNPICKED' ? 'warning' : 'success'}
      title={t.completionTitle[completion.modeCode]}
    >
      {parts.join(', ')}
    </AlertBanner>
  );
};

export const NoLotsNotice = ({ lines }: { lines: MaterialIssueRequestLineView[] }) =>
  lines.some((line) => (line.lots ?? []).length > 0) ? null : (
    <AlertBanner variant="info">{t.noLots}</AlertBanner>
  );

export const ExcessNotice = ({
  lines,
  issued,
}: {
  lines: MaterialIssueRequestLineView[];
  issued: boolean;
}) => {
  const total = lines.reduce((sum, line) => sum + (line.excessQty ?? 0), 0);
  if (total <= 0) return null;
  const units = new Set(lines.map((line) => line.uomCode));
  const qty =
    units.size === 1 ? `${formatQty(total)} ${[...units][0] ?? ''}`.trim() : formatQty(total);

  return (
    <AlertBanner variant="info">{issued ? t.excessIssued(qty) : t.excessPlanned(qty)}</AlertBanner>
  );
};
