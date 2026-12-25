import { messages } from '@omf-mes/i18n';
import { useState, type ReactNode } from 'react';

import { plantToday } from '../../patterns/plant-time';
import {
  PcButton,
  PcGrid,
  PcLoadFailed,
  pcMidColumn,
  pcQtyColumn,
  PcSection,
  pcTextColumn,
  type PcColumn,
} from '../../patterns/pop-pc';
import type { PopScreen } from '../../patterns/pop-screen-catalog';
import { countOf } from '../../patterns/pop-screen-nav';
import { PuScreen, puCx, puToast } from '../../patterns/pop-uniform';
import { issueRequestRowsOf, type IssueRequestRow, type IssueRequestState } from './issue-requests';
import { LoginHint } from './login-hint';
import { useIssueRequests } from './queries';
import { MAX_SHORTCUTS } from './shortcuts';
import { PcWorkStatus } from './pc-work-status';
import { useHome, useStockFigures } from './use-home';
import './uniform.css';
import './pc.css';

const t = messages.popChrome.home;
const stock = messages.popStockInquiry;
const labels = messages.goodsIssueQr.pc;

const orNone = (value: string | null): string => value ?? stock.none;

const STATE_CLASS: Partial<Record<IssueRequestState, string>> = {
  NO_STOCK: 'psi-bad',
  PICKING: 'psi-new',
};

const dueText = (row: IssueRequestRow): string => {
  if (row.dueDay === null || row.daysLeft === null) return t.issueNoDue;
  const day = row.dueDay.slice(5);
  if (row.daysLeft === 0) return `${day} ${t.issueToday}`;

  return row.daysLeft < 0 ? `${day} ${t.issueLate(-row.daysLeft)}` : day;
};

const REQUEST_COLUMNS: PcColumn<IssueRequestRow>[] = [
  pcMidColumn('no', stock.columns.no, 44, (_row, index) => index + 1),
  {
    key: 'due',
    header: t.issueDue,
    width: 120,
    render: (row) => (
      <span
        className={puCx(
          row.daysLeft !== null && row.daysLeft < 0 && 'psi-bad',
          row.daysLeft === 0 && 'psi-new',
        )}
      >
        {dueText(row)}
      </span>
    ),
  },
  pcMidColumn('state', t.issueState, 110, (row) => (
    <span className={STATE_CLASS[row.state]}>
      {row.state === 'PICKING' && row.pickedItemCount !== null
        ? t.issuePicking(row.pickedItemCount, row.itemCount)
        : t.issueStates[row.state]}
    </span>
  )),
  pcTextColumn('line', labels.line, 110, (row) => row.lineCodes.join(', ') || stock.none),
  pcTextColumn('destination', labels.destination, 90, (row) => orNone(row.warehouseCode)),
  pcTextColumn('itemCode', stock.columns.itemCode, 130, (row) => orNone(row.itemCode)),
  pcTextColumn('itemName', stock.columns.itemName, undefined, (row) => orNone(row.itemName)),
  pcQtyColumn('itemCount', messages.popMaterialLotLabel.pc.itemCount, 60, (row) =>
    row.itemCount.toLocaleString('ko-KR'),
  ),
  pcTextColumn(
    'workOrder',
    messages.materialReturn.pc.workOrderNo,
    160,
    (row) => row.workOrderNos.join(', ') || stock.none,
  ),
];

const IssueRequests = ({ warehouseId }: { warehouseId: number }) => {
  const requests = useIssueRequests(warehouseId);
  const rows = issueRequestRowsOf(requests.data ?? [], plantToday());

  return (
    <PcSection
      title={t.issueTitle}
      head={
        requests.data === undefined ? null : (
          <span className="psi-note">{t.issueCount(rows.length)}</span>
        )
      }
    >
      <PcGrid
        label={t.issueTitle}
        storageKey="omf-mes:pop-pc:columns:home:issue-requests"
        columns={REQUEST_COLUMNS}
        rows={rows}
        rowKey={(row) => String(row.pickingOrderId)}
        rowClass={() => 'is-fixed'}
        isLoading={requests.isPending}
        empty={
          requests.isError ? (
            <PcLoadFailed
              title={t.issueFailed}
              retryLabel={stock.retry}
              onRetry={() => {
                void requests.refetch();
              }}
            />
          ) : (
            t.issueNone
          )
        }
      />
    </PcSection>
  );
};

const LinkRow = ({
  name,
  value,
  tone,
  label,
  isLocked,
  onOpen,
}: {
  name: string;
  value: string;
  tone?: string;
  label?: string;
  isLocked: boolean;
  onOpen: () => void;
}) => (
  <li>
    <button type="button" aria-label={label} disabled={isLocked} onClick={onOpen}>
      <span className="psi-tree-name">{name}</span>
      <b className={puCx('psi-tree-count', tone)}>{value}</b>
    </button>
  </li>
);

const FIGURE_TONES: Record<string, string> = { 'is-bad': 'psi-bad', 'is-warn': 'psi-warn' };

const StockFigures = ({
  warehouseId,
  isLocked,
  onOpen,
}: {
  warehouseId: number;
  isLocked: boolean;
  onOpen: () => void;
}) => {
  const { summary, rows, isError } = useStockFigures(warehouseId);

  return (
    <PcSection
      title={t.stockTitle}
      head={
        isError ? (
          <span className="psi-note is-error" role="alert">
            {t.stockFailed}
          </span>
        ) : summary === undefined ? null : (
          <span className="psi-note">{t.stockTotals(summary.itemCount, summary.lotCount)}</span>
        )
      }
    >
      <ul className="psi-tree" aria-label={t.stockTitle}>
        {rows.map(({ key, label, count, tone }) => (
          <LinkRow
            key={key}
            name={label}
            value={count === undefined ? stock.none : t.stockItemCount(count)}
            tone={
              tone === null || count === undefined || count === 0 ? undefined : FIGURE_TONES[tone]
            }
            isLocked={isLocked}
            onOpen={onOpen}
          />
        ))}
      </ul>
    </PcSection>
  );
};

const Remaining = ({
  pending,
  isLocked,
  onOpen,
}: {
  pending: readonly { screen: PopScreen; count: number }[];
  isLocked: boolean;
  onOpen: (screen: PopScreen) => void;
}) => (
  <PcSection
    title={t.remainingTitle}
    head={
      <span className="psi-note">
        {t.remainingCount(pending.reduce((sum, { count }) => sum + count, 0))}
      </span>
    }
  >
    {pending.length === 0 ? (
      <div className="psi-panel">{t.remainingNone}</div>
    ) : (
      <ul className="psi-tree" aria-label={t.remainingTitle}>
        {pending.map(({ screen, count }) => (
          <LinkRow
            key={screen.path}
            name={screen.name}
            value={t.remainingCount(count)}
            label={messages.popChrome.remaining.count(screen.name, count)}
            isLocked={isLocked}
            onOpen={() => {
              onOpen(screen);
            }}
          />
        ))}
      </ul>
    )}
  </PcSection>
);

const ShortcutPicker = ({
  screens,
  picked,
  onChange,
}: {
  screens: readonly PopScreen[];
  picked: readonly PopScreen[];
  onChange: (paths: string[]) => void;
}) => (
  <PcSection
    title={t.shortcutsTitle}
    head={
      <span className="psi-note">
        {t.editCount(picked.length, MAX_SHORTCUTS)} {t.editHint(MAX_SHORTCUTS)}
      </span>
    }
  >
    <div className="psi-panel">
      <div className="hpc-picks">
        {screens.map((screen) => {
          const isOn = picked.includes(screen);

          return (
            <label key={screen.path} className="psi-cell">
              <input
                type="checkbox"
                className="psi-check"
                checked={isOn}
                disabled={!isOn && picked.length >= MAX_SHORTCUTS}
                onChange={() => {
                  const paths = picked.map((each) => each.path);
                  onChange(
                    isOn ? paths.filter((path) => path !== screen.path) : [...paths, screen.path],
                  );
                }}
              />
              {screen.name}
            </label>
          );
        })}
      </div>
    </div>
  </PcSection>
);

export const PcHome = (): ReactNode => {
  const home = useHome();
  const [isEditing, setEditing] = useState(false);
  const { go, isLocked, stockScreen, warehouseId } = home;

  return (
    <main className="pop-ui pu-wh psi-screen hpc" aria-label={t.title}>
      <h1 className="psi-title">{t.title}</h1>
      <PuScreen className="psi-body is-single">
        <div className="psi-cond">
          <b className="hpc-greet">
            {home.name === '' ? t.greetingAnonymous : t.greeting(home.name)}
          </b>
          {isLocked ? (
            <span className="psi-note">
              <LoginHint />
            </span>
          ) : null}
          <div className="psi-cell" role="group" aria-label={t.shortcutsTitle}>
            {home.shortcuts.length === 0 ? null : t.shortcutsTitle}
            {home.shortcuts.map((screen) => {
              const count = countOf(screen, home.workCounts.counts);

              return (
                <PcButton
                  key={screen.path}
                  disabled={isLocked}
                  aria-label={
                    count > 0 ? messages.popChrome.remaining.count(screen.name, count) : undefined
                  }
                  onClick={() => {
                    go(screen);
                  }}
                >
                  {screen.name}
                  {count > 0 ? <span className="psi-new">{count}</span> : null}
                </PcButton>
              );
            })}
          </div>
          <div className="psi-tools">
            <span className="hpc-clock">{home.clock}</span>
            {isEditing ? (
              <>
                <PcButton
                  onClick={() => {
                    home.savePaths(null);
                  }}
                >
                  {t.editReset}
                </PcButton>
                <PcButton
                  isPrimary
                  onClick={() => {
                    setEditing(false);
                    puToast(t.editSaved);
                  }}
                >
                  {t.editDone}
                </PcButton>
              </>
            ) : (
              <PcButton
                aria-label={`${t.shortcutsTitle} ${t.edit}`}
                onClick={() => {
                  setEditing(true);
                }}
              >
                {t.edit}
              </PcButton>
            )}
          </div>
        </div>
        {isEditing ? (
          <ShortcutPicker
            screens={home.access.screens}
            picked={home.shortcuts}
            onChange={home.savePaths}
          />
        ) : (
          <div className="psi-cols is-home">
            {warehouseId === null ? (
              <PcWorkStatus onNext={home.openWorkOrder} />
            ) : (
              <IssueRequests warehouseId={warehouseId} />
            )}
            <div className="hpc-side">
              {warehouseId !== null && stockScreen !== null ? (
                <StockFigures
                  warehouseId={warehouseId}
                  isLocked={isLocked}
                  onOpen={() => {
                    go(stockScreen);
                  }}
                />
              ) : null}
              <Remaining pending={home.pending} isLocked={isLocked} onOpen={go} />
            </div>
          </div>
        )}
      </PuScreen>
    </main>
  );
};
