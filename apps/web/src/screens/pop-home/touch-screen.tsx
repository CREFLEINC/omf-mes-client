import { messages } from '@omf-mes/i18n';
import { useId, useState, type ReactNode } from 'react';

import type { PopScreen } from '../../patterns/pop-screen-catalog';
import { countOf, GROUP_ICONS, navIcon, usePopNavigation } from '../../patterns/pop-screen-nav';
import {
  PuButton,
  PuChip,
  PuCount,
  PuEmpty,
  PuIcon,
  PuNote,
  PuScreen,
  PuScrollList,
  PuSection,
  puCx,
  puToast,
} from '../../patterns/pop-uniform';
import { IssueRequestCard } from './issue-request-card';
import { LoginHint } from './login-hint';
import { MAX_SHORTCUTS } from './shortcuts';
import { StatusCard } from './status-card';
import { useHome, useStockFigures } from './use-home';
import './uniform.css';

const t = messages.popChrome.home;

const SHORTCUT_ICONS: readonly { path: string; icon: ReactNode }[] = [
  {
    path: '/pop/production-result',
    icon: navIcon(
      <>
        <path d="M3 21V10l5 3v-3l5 3V6l5-3v18z" />
        <path d="M3 21h18" />
      </>,
    ),
  },
  {
    path: '/pop/work-start',
    icon: navIcon(
      <>
        <path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z" />
        <path d="M14 3v5h5M9 13h6M9 17h6" />
      </>,
    ),
  },
  {
    path: '/pop/work-hold',
    icon: navIcon(
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M10 9v6M14 9v6" />
      </>,
    ),
  },
  {
    path: '/pop/material-input',
    icon: navIcon(<path d="M12 3v12m-5-5 5 5 5-5M5 21h14" />),
  },
];

const PENCIL_ICON = (
  <svg
    className="pu-ic"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
  </svg>
);

const iconOf = (screen: PopScreen): ReactNode =>
  SHORTCUT_ICONS.find((entry) => entry.path === screen.path)?.icon ?? GROUP_ICONS[screen.group];

interface RemainingEntry {
  screen: PopScreen;
  count: number;
}

const RemainingCard = ({
  titleId,
  locked,
  pending,
}: {
  titleId: string;
  locked: boolean;
  pending: readonly RemainingEntry[];
}) => {
  const { go } = usePopNavigation();
  const total = pending.reduce((sum, entry) => sum + entry.count, 0);

  return (
    <PuSection
      labelId={titleId}
      title={t.remainingTitle}
      className="home-remaining"
      meta={total > 0 ? <b className="home-total">{t.remainingCount(total)}</b> : undefined}
    >
      {pending.length === 0 ? (
        <PuEmpty icon="ok" title={t.remainingNone} />
      ) : (
        <PuScrollList label={t.remainingTitle}>
          <div className="pu-list" role="list" aria-label={t.remainingTitle}>
            {pending.map(({ screen, count }) => (
              <div key={screen.path} role="listitem" data-scroll-row={screen.path}>
                <button
                  type="button"
                  className="pu-item home-row"
                  aria-label={messages.popChrome.remaining.count(screen.name, count)}
                  disabled={locked}
                  onClick={() => {
                    go(screen);
                  }}
                >
                  <span className="main">
                    <b>{screen.name}</b>
                  </span>
                  <strong className="count">{t.remainingCount(count)}</strong>
                  <PuIcon name="chevr" />
                </button>
              </div>
            ))}
          </div>
        </PuScrollList>
      )}
    </PuSection>
  );
};

const StockCard = ({
  titleId,
  warehouseId,
  stockScreen,
  locked,
}: {
  titleId: string;
  warehouseId: number;
  stockScreen: PopScreen;
  locked: boolean;
}) => {
  const { go } = usePopNavigation();
  const { summary, rows, isError } = useStockFigures(warehouseId);
  const open = () => {
    go(stockScreen);
  };

  return (
    <PuSection
      labelId={titleId}
      title={t.stockTitle}
      className="home-stock"
      grow={false}
      meta={
        summary === undefined ? undefined : (
          <span className="home-hint">{t.stockTotals(summary.itemCount, summary.lotCount)}</span>
        )
      }
    >
      {isError && <PuNote tone="bad">{t.stockFailed}</PuNote>}
      <div className="home-figs">
        {rows.map(({ key, label, count, tone }) => (
          <button
            key={key}
            type="button"
            className="pu-item home-fig"
            disabled={locked}
            onClick={open}
          >
            <span>{label}</span>
            <strong className={puCx(count !== undefined && count > 0 && tone)}>
              {count === undefined ? '–' : t.stockItemCount(count)}
            </strong>
          </button>
        ))}
      </div>
    </PuSection>
  );
};

export const TouchHome = (): ReactNode => {
  const titleId = useId();
  const {
    access,
    clock,
    go,
    isLocked,
    isWarehouse,
    name,
    openWorkOrder,
    pending,
    savePaths,
    shortcuts,
    stockScreen,
    warehouseId,
    workCounts,
  } = useHome();
  const [isEditing, setIsEditing] = useState(false);

  return (
    <PuScreen className="home-u" labelledBy={titleId}>
      <h1 id={titleId} className="pop-visually-hidden">
        {t.title}
      </h1>
      <div className="home-greet">
        <h2>{name === '' ? t.greetingAnonymous : t.greeting(name)}</h2>
        <span className="when">
          <PuIcon name="clock" />
          {clock}
        </span>
        <p>{isLocked ? <LoginHint /> : t.greetingSub}</p>
      </div>

      {isEditing ? null : isWarehouse && warehouseId !== null ? (
        <div className="home-top is-warehouse">
          <IssueRequestCard titleId={`${titleId}-issue`} warehouseId={warehouseId} />
          <div className="home-side">
            {stockScreen !== null && (
              <StockCard
                titleId={`${titleId}-stock`}
                warehouseId={warehouseId}
                stockScreen={stockScreen}
                locked={isLocked}
              />
            )}
            <RemainingCard titleId={`${titleId}-rem`} locked={isLocked} pending={pending} />
          </div>
        </div>
      ) : (
        <div className="home-top">
          <StatusCard titleId={`${titleId}-status`} onNext={openWorkOrder} />
          <RemainingCard titleId={`${titleId}-rem`} locked={isLocked} pending={pending} />
        </div>
      )}

      <PuSection
        labelId={`${titleId}-sc`}
        title={t.shortcutsTitle}
        grow={isEditing}
        className={puCx('home-shortcuts', isEditing && 'is-editing')}
        head={
          isEditing ? (
            <>
              <PuChip tone="info">{t.editCount(shortcuts.length, MAX_SHORTCUTS)}</PuChip>
              <span className="home-hint">{t.editHint(MAX_SHORTCUTS)}</span>
            </>
          ) : undefined
        }
        meta={
          isEditing ? (
            <>
              <PuButton
                onClick={() => {
                  savePaths(null);
                }}
              >
                {t.editReset}
              </PuButton>
              <PuButton
                variant="primary"
                onClick={() => {
                  setIsEditing(false);
                  puToast(t.editSaved);
                }}
              >
                {t.editDone}
              </PuButton>
            </>
          ) : (
            <PuButton
              size="sm"
              className="home-edit"
              onClick={() => {
                setIsEditing(true);
              }}
            >
              {PENCIL_ICON}
              {t.edit}
            </PuButton>
          )
        }
      >
        {isEditing ? (
          <div className="home-tiles is-edit">
            {access.screens.map((screen) => {
              const picked = shortcuts.includes(screen);
              const isFull = !picked && shortcuts.length >= MAX_SHORTCUTS;
              return (
                <button
                  key={screen.path}
                  type="button"
                  className={puCx('home-tile', picked && 'is-on')}
                  aria-pressed={picked}
                  aria-label={picked ? t.editPicked(screen.name) : screen.name}
                  disabled={isFull}
                  onClick={() => {
                    const visible = shortcuts.map((entry) => entry.path);
                    savePaths(
                      picked
                        ? visible.filter((path) => path !== screen.path)
                        : [...visible, screen.path],
                    );
                  }}
                >
                  {iconOf(screen)}
                  <span className="name">{screen.name}</span>
                  <span className={puCx('pu-tick', picked && 'is-on')} aria-hidden="true">
                    {picked && <PuIcon name="check" />}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="home-tiles">
            {shortcuts.map((screen) => {
              const count = countOf(screen, workCounts.counts);
              return (
                <button
                  key={screen.path}
                  type="button"
                  className="home-tile"
                  aria-label={
                    count > 0 ? messages.popChrome.remaining.count(screen.name, count) : undefined
                  }
                  disabled={isLocked}
                  onClick={() => {
                    go(screen);
                  }}
                >
                  {iconOf(screen)}
                  <span className="name">{screen.name}</span>
                  {count > 0 && (
                    <span className="cnt" aria-hidden="true">
                      <PuCount>{count}</PuCount>
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </PuSection>
    </PuScreen>
  );
};
