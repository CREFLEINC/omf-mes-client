import { Button, Chip, Dialog, Icon, Skeleton, type ChipStatus } from '@crefle/web-ui';
import type { DashboardEquipmentDetail, DashboardEquipmentStatusCode } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import {
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';

import { InfoTip } from '../../patterns/info-tip';
import { formatPlantDateTime } from '../../patterns/plant-time';
import {
  EQUIPMENT_STATUS_ORDER,
  equipmentNameOf,
  extraTypeOf,
  toEquipmentGroups,
  toStoppedItems,
  type EquipmentCell,
  type EquipmentItemView,
  type EquipmentView,
} from './equipment';
import { useDashboardEquipmentDetail } from './queries';
import { formatFigure } from './types';
import { EmptyLine, KpiTile, Panel, RankBars, StackedBar100 } from './viz';

const t = messages.dashboard.equipment;

export const EQUIPMENT_STATUS_TONE: Record<DashboardEquipmentStatusCode, ChipStatus> = {
  RUNNING: 'success',
  STOPPED: 'error',
  WAITING: 'warning',
  CHANGEOVER: 'info',
  IDLE: 'idle',
};

export const formatElapsed = (minutes: number | null): string =>
  minutes === null ? t.none : t.elapsedText(Math.floor(minutes / 60), minutes % 60);

export const formatDefectRate = (rate: number | null): string =>
  rate === null ? t.none : t.percent(formatFigure(rate));

export const formatCycleTime = (seconds: number | null): string =>
  seconds === null ? t.none : t.seconds(formatFigure(seconds));

export const describeReason = (item: EquipmentItemView): string =>
  item.statusCode === 'RUNNING' ? t.none : (item.reasonName ?? t.reasonUnknown);

const StatusChip = ({ statusCode }: { statusCode: DashboardEquipmentStatusCode }) => (
  <Chip size="sm" status={EQUIPMENT_STATUS_TONE[statusCode]}>
    {t.status[statusCode]}
  </Chip>
);

export const usePointerInput = (): RefObject<boolean> => {
  const ref = useRef(false);

  useEffect(() => {
    const onPointer = () => {
      ref.current = true;
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') ref.current = false;
    };
    document.addEventListener('pointerdown', onPointer, true);
    document.addEventListener('keydown', onKey, true);

    return () => {
      document.removeEventListener('pointerdown', onPointer, true);
      document.removeEventListener('keydown', onKey, true);
    };
  }, []);

  return ref;
};

const tileTitleOf = (item: EquipmentItemView): string =>
  [
    item.equipmentName,
    item.equipmentCode,
    ...(item.productionLineName === null ? [] : [`${t.line} ${item.productionLineName}`]),
    `${t.statusColumn} ${t.status[item.statusCode]}`,
    `${t.todayQty} ${formatFigure(item.todayTotalQty)} EA`,
    ...(item.statusCode === 'RUNNING'
      ? [
          `${t.ngQty} ${formatFigure(item.todayNgQty)} EA`,
          `${t.defectRate} ${formatDefectRate(item.defectRate)}`,
          `${t.standardCycleTime} ${formatCycleTime(item.standardCycleTimeSec)}`,
        ]
      : [
          `${t.reason} ${describeReason(item)}`,
          `${t.elapsed} ${formatElapsed(item.elapsedMinutes)}`,
        ]),
  ].join('\n');

export const pointerFocusProps = (pointerInput: RefObject<boolean>) => ({
  onFocus: (event: FocusEvent<HTMLButtonElement>) => {
    event.currentTarget.toggleAttribute('data-pointer-focus', pointerInput.current);
  },
  onBlur: (event: FocusEvent<HTMLButtonElement>) => {
    event.currentTarget.removeAttribute('data-pointer-focus');
  },
  onKeyDown: (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== 'Escape') event.currentTarget.removeAttribute('data-pointer-focus');
  },
});

interface EquipmentCellButtonProps {
  cell: EquipmentCell;
  dimmed: boolean;
  onOpen: (item: EquipmentItemView) => void;
  pointerInput: RefObject<boolean>;
}

const EquipmentCellButton = ({
  cell: { item, label },
  dimmed,
  onOpen,
  pointerInput,
}: EquipmentCellButtonProps) => (
  <li>
    <button
      type="button"
      className={`dash-eq-cell dash-eq-${item.statusCode.toLowerCase()}${dimmed ? ' is-dimmed' : ''}`}
      onClick={() => {
        onOpen(item);
      }}
      {...pointerFocusProps(pointerInput)}
      aria-label={`${t.openDetail(equipmentNameOf(item))} ${t.status[item.statusCode]}`}
      title={tileTitleOf(item)}
    >
      {label}
    </button>
  </li>
);

const formatDuration = (ms: number | null): string =>
  ms === null ? t.none : formatElapsed(Math.round(ms / 60_000));

const signed = (value: number): string =>
  value > 0 ? `+${formatFigure(value)}` : formatFigure(value);

const qtyText = (value: number): string => `${formatFigure(value)} EA`;

interface EquipmentDetailDialogProps {
  item: EquipmentItemView | null;
  onClose: () => void;
}

const Fact = ({
  label,
  children,
  wide = false,
  strong = false,
}: {
  label: string;
  children: ReactNode;
  wide?: boolean;
  strong?: boolean;
}) => (
  <div className={wide ? 'dash-fact dash-fact-wide' : 'dash-fact'}>
    <dt>{label}</dt>
    <dd className={strong ? 'dash-fact-strong' : undefined}>{children}</dd>
  </div>
);

const detailSubOf = (item: EquipmentItemView): string => {
  const name = item.equipmentName.trim();
  const showName = name !== '' && name !== item.equipmentCode && name !== item.productionLineName;

  return [showName ? name : null, item.productionLineName, item.tonnage]
    .filter((part): part is string => part !== null && part !== '')
    .join(' · ');
};

const DetailSection = ({
  title,
  sub,
  info,
  children,
}: {
  title: string;
  sub?: string;
  info?: string;
  children: ReactNode;
}) => (
  <section aria-label={title} className="dash-detail-section">
    {info === undefined ? (
      <h3 className="dash-detail-title">{title}</h3>
    ) : (
      <div className="info-label">
        <h3 className="dash-detail-title">{title}</h3>
        <InfoTip text={info} />
      </div>
    )}
    {sub !== undefined && <p className="dash-detail-sub dash-detail-lead">{sub}</p>}
    {children}
  </section>
);

const ProgressBar = ({ rate }: { rate: number | null }) => (
  <span className="dash-rank-track dash-detail-progress" aria-hidden="true">
    <span
      className="dash-rank-bar dash-rank-bar-top"
      style={{ width: `${String(Math.min(100, Math.max(0, rate ?? 0)))}%` }}
    />
  </span>
);

const EquipmentDetailDialog = ({ item, onClose }: EquipmentDetailDialogProps) => {
  const sub = item === null ? '' : detailSubOf(item);
  const detail = useDashboardEquipmentDetail(item?.equipmentId ?? null);
  const extra = detail.data;
  const pending = (
    <p className="dash-detail-none" aria-live="polite">
      {detail.isPending ? t.detailLoading : t.detailFailed}
    </p>
  );
  const since = item === null ? null : formatPlantDateTime(item.statusSince);
  const output =
    extra !== undefined
      ? extra.output
      : {
          totalQty: item?.todayTotalQty ?? 0,
          ngQty: item?.todayNgQty ?? 0,
          defectRate: item?.defectRate ?? null,
        };
  const time = extra?.time;
  const timeEntries =
    time === undefined
      ? []
      : [
          { key: 'running', label: t.runningTime, value: time.runningMs },
          { key: 'stopped', label: t.stoppedInWork, value: time.stoppedMs },
          ...(time.noWorkMs === null
            ? []
            : [{ key: 'noWork', label: t.noWorkTime, value: time.noWorkMs }]),
        ];

  return (
    <Dialog
      open={item !== null}
      onClose={onClose}
      showCloseButton={false}
      footer={
        <Button variant="outlined" onClick={onClose}>
          {messages.common.close}
        </Button>
      }
      title={
        item === null ? undefined : (
          <span className="dash-detail-head">
            <span className="dash-detail-head-row">
              <span className="dash-detail-code">{item.equipmentCode}</span>
              <StatusChip statusCode={item.statusCode} />
            </span>
            {sub !== '' && <span className="dash-detail-sub">{sub}</span>}
          </span>
        )
      }
      size="lg"
      className="dash-detail-dialog"
    >
      {item !== null && (
        <div className="dash-detail">
          <div className="dash-kpis dash-detail-kpis">
            <KpiTile label={t.todayQty} value={formatFigure(output.totalQty)} unit="EA">
              {extra !== undefined && <span>{t.goodNote(formatFigure(extra.output.goodQty))}</span>}
            </KpiTile>
            <KpiTile
              label={t.defectRate}
              value={output.defectRate === null ? t.none : formatFigure(output.defectRate)}
              unit={output.defectRate === null ? undefined : '%'}
            >
              <span>{t.ngNote(formatFigure(output.ngQty))}</span>
            </KpiTile>
            <KpiTile
              label={t.availabilityRate}
              value={
                time === undefined || time.availabilityRate === null
                  ? t.none
                  : formatFigure(time.availabilityRate)
              }
              unit={time === undefined || time.availabilityRate === null ? undefined : '%'}
            >
              {time !== undefined && <span>{t.runningNote(formatDuration(time.runningMs))}</span>}
            </KpiTile>
            <KpiTile label={t.elapsed} value={formatElapsed(item.elapsedMinutes)}>
              {item.statusCode !== 'RUNNING' && <span>{describeReason(item)}</span>}
              {since !== null && <span>{t.sinceNote(since)}</span>}
            </KpiTile>
          </div>
          {detail.isError && (
            <div className="dash-lots-state" role="alert">
              <span>{t.detailFailed}</span>
              <Button
                variant="outlined"
                size="sm"
                onClick={() => {
                  void detail.refetch();
                }}
              >
                {messages.common.retry}
              </Button>
            </div>
          )}
          <div className="dash-detail-columns">
            <div className="dash-detail-column">
              <DetailSection title={t.groupWork}>
                {item.currentWorkOrderNo === null ? (
                  <p className="dash-detail-none">{t.noWork}</p>
                ) : (
                  <dl className="dash-facts">
                    <Fact label={t.workOrder} wide>
                      <span className="dash-nowrap">{item.currentWorkOrderNo}</span>
                    </Fact>
                    <Fact label={t.item} wide>
                      {item.currentItemCode === null
                        ? t.none
                        : `${item.currentItemCode} ${item.currentItemName ?? ''}`.trim()}
                    </Fact>
                    {extra?.workOrder != null && (
                      <Fact label={t.progress} wide>
                        <span className="dash-detail-progress-row">
                          <ProgressBar rate={extra.workOrder.progressRate} />
                          <span>
                            {t.progressValue(
                              formatFigure(extra.workOrder.producedQty),
                              formatFigure(extra.workOrder.orderQty),
                              formatDefectRate(extra.workOrder.progressRate),
                            )}
                          </span>
                        </span>
                      </Fact>
                    )}
                  </dl>
                )}
                <dl className="dash-facts dash-facts-after">
                  {extra?.mold != null && (
                    <Fact label={t.mold} wide>
                      {t.moldValue(
                        extra.mold.moldCode,
                        extra.mold.moldName,
                        formatFigure(extra.mold.cavityCount),
                      )}
                    </Fact>
                  )}
                  <Fact label={t.standardCycleTime}>
                    {formatCycleTime(item.standardCycleTimeSec)}
                  </Fact>
                </dl>
              </DetailSection>
              <DetailSection title={t.groupStandard}>
                {extra === undefined ? (
                  pending
                ) : extra.standardOutput.expectedQty === null ? (
                  <p className="dash-detail-none">{t.none}</p>
                ) : (
                  <>
                    <RankBars
                      entries={[
                        {
                          key: 'standard',
                          label: t.standardQty,
                          value: extra.standardOutput.expectedQty,
                        },
                        { key: 'actual', label: t.actualQty, value: extra.output.totalQty },
                      ]}
                      formatValue={qtyText}
                      showShare={false}
                    />
                    {extra.standardOutput.differenceQty !== null && (
                      <p className="dash-detail-sub">
                        {t.differenceLine(signed(extra.standardOutput.differenceQty))}
                      </p>
                    )}
                  </>
                )}
                {extra !== undefined && extra.standardOutput.excludedSessionCount > 0 && (
                  <p className="dash-detail-none">
                    {t.excludedSessions(formatFigure(extra.standardOutput.excludedSessionCount))}
                  </p>
                )}
              </DetailSection>
            </div>
            <div className="dash-detail-column">
              <DetailSection title={t.groupTime} sub={t.groupTimeSub}>
                {extra === undefined ? (
                  pending
                ) : timeEntries.every((entry) => entry.value <= 0) ? (
                  <p className="dash-detail-none">{t.none}</p>
                ) : (
                  <StackedBar100 entries={timeEntries} formatValue={formatDuration} />
                )}
              </DetailSection>
              <DetailSection title={t.groupStops}>
                {extra === undefined ? (
                  pending
                ) : extra.stopReasons.length === 0 ? (
                  <p className="dash-detail-none">{t.stopsEmpty}</p>
                ) : (
                  <RankBars
                    entries={extra.stopReasons.map((reason) => ({
                      key: `reason:${reason.reasonCode ?? ''}`,
                      label: reason.reasonName ?? t.reasonUnknown,
                      value: reason.durationMs,
                    }))}
                    formatValue={formatDuration}
                    showShare={false}
                  />
                )}
              </DetailSection>
              <DetailSection title={t.groupDefects} info={t.unassignedNote}>
                {extra === undefined ? (
                  pending
                ) : (
                  <>
                    {extra.defectTypes.length === 0 ? (
                      <p className="dash-detail-none">{t.defectsEmpty}</p>
                    ) : (
                      <RankBars
                        entries={extra.defectTypes.map((defect) => ({
                          key: String(defect.defectCodeId),
                          label: defect.defectName,
                          value: defect.qty,
                        }))}
                        formatValue={qtyText}
                        showShare={false}
                      />
                    )}
                    {extra.untypedNgQty > 0 && (
                      <p className="dash-detail-none">
                        {t.untypedQty(formatFigure(extra.untypedNgQty))}
                      </p>
                    )}
                  </>
                )}
              </DetailSection>
            </div>
          </div>
        </div>
      )}
    </Dialog>
  );
};

export interface EquipmentPanelProps {
  view: EquipmentView | null;
  isLoading: boolean;
  isFailed: boolean;
}

const gate = ({ view, isLoading, isFailed }: EquipmentPanelProps) => {
  if (isLoading) return <Skeleton variant="rect" height="16rem" />;
  if (view === null) {
    return <EmptyLine live text={isFailed ? t.failed : t.absent} />;
  }

  return null;
};

export const EquipmentBoard = (props: EquipmentPanelProps) => {
  const [status, setStatus] = useState<DashboardEquipmentStatusCode | null>(null);
  const [openedId, setOpenedId] = useState<number | null>(null);
  const pointerInput = usePointerInput();
  const blocked = gate(props);
  const { view } = props;

  const body = (() => {
    if (blocked !== null || view === null) return blocked;
    if (view.items.length === 0) {
      return <EmptyLine live text={t.empty} />;
    }

    const groups = toEquipmentGroups(view.items);
    const opened = view.items.find((item) => item.equipmentId === openedId) ?? null;
    const openTile = (target: EquipmentItemView): void => {
      setOpenedId(target.equipmentId);
    };

    return (
      <>
        <div className="dash-eq-filter" role="group" aria-label={t.legend}>
          <Chip
            variant="filter"
            size="sm"
            selected={status === null}
            onSelectedChange={() => {
              setStatus(null);
            }}
          >
            {`${t.allStatuses} ${formatFigure(view.items.length)}`}
          </Chip>
          {EQUIPMENT_STATUS_ORDER.map((code) => (
            <Chip
              key={code}
              variant="filter"
              size="sm"
              selected={status === code}
              onSelectedChange={() => {
                setStatus(status === code ? null : code);
              }}
            >
              <span className="dash-eq-filter-label">
                <span
                  className={`dash-dot dash-dot-${EQUIPMENT_STATUS_TONE[code]}`}
                  aria-hidden="true"
                />
                {`${t.status[code]} ${formatFigure(view.items.filter((item) => item.statusCode === code).length)}`}
              </span>
            </Chip>
          ))}
        </div>
        {groups.map((group) => (
          <section key={group.key} className="dash-eq-group">
            <h3 className="dash-eq-group-title">
              {group.name ?? t.untypedGroup}{' '}
              <span>{t.countOf(formatFigure(group.cells.length))}</span>
            </h3>
            <ul className="dash-eq-cells">
              {group.cells.map((cell) => (
                <EquipmentCellButton
                  key={cell.item.equipmentId}
                  cell={cell}
                  dimmed={status !== null && status !== cell.item.statusCode}
                  onOpen={openTile}
                  pointerInput={pointerInput}
                />
              ))}
            </ul>
          </section>
        ))}
        <EquipmentDetailDialog
          item={opened}
          onClose={() => {
            setOpenedId(null);
          }}
        />
      </>
    );
  })();

  return (
    <Panel
      title={t.boardTitle}
      sub={view === null ? undefined : t.boardSub(view.totalCount)}
      tag={t.tagLive}
      className="dash-span-wide"
    >
      {body}
    </Panel>
  );
};

export const STOPPED_GROUP_SHOWN = 1;

const StoppedMoreDialog = ({
  statusCode,
  items,
  onClose,
  onOpenRow,
  pointerInput,
}: {
  statusCode: DashboardEquipmentStatusCode | null;
  items: readonly EquipmentItemView[];
  onClose: () => void;
  onOpenRow: (item: EquipmentItemView) => void;
  pointerInput: RefObject<boolean>;
}) => (
  <Dialog
    open={statusCode !== null && items.length > 0}
    onClose={onClose}
    showCloseButton={false}
    footer={
      <Button variant="outlined" onClick={onClose}>
        {messages.common.close}
      </Button>
    }
    title={
      statusCode === null ? undefined : (
        <span className="dash-detail-head">
          <span className="dash-detail-head-row">
            <span
              className={`dash-dot dash-dot-${EQUIPMENT_STATUS_TONE[statusCode]}`}
              aria-hidden="true"
            />
            {t.stoppedGroupCaption(t.status[statusCode])}
          </span>
          <span className="dash-detail-sub">{t.stoppedMoreCount(formatFigure(items.length))}</span>
        </span>
      )
    }
    size="lg"
    className="dash-detail-dialog dash-stopped-more-dialog"
  >
    {statusCode !== null && (
      <div className="dash-more-list">
        <div className="dash-more-colhead" aria-hidden="true">
          <span>{t.stoppedEquipmentColumn}</span>
          <span>{t.stoppedReasonColumn}</span>
          <span>{t.stoppedElapsedColumn}</span>
        </div>
        <ul aria-label={t.stoppedGroupCaption(t.status[statusCode])}>
          {items.map((item) => (
            <li key={item.equipmentId}>
              <button
                type="button"
                className="dash-more-row"
                {...pointerFocusProps(pointerInput)}
                aria-label={`${t.openDetail(equipmentNameOf(item))} · ${describeReason(item)} · ${formatElapsed(item.elapsedMinutes)}`}
                onClick={() => {
                  onOpenRow(item);
                }}
              >
                <span className="dash-more-name">
                  <span className="dash-more-code">{equipmentNameOf(item)}</span>
                  {extraTypeOf(item) !== null && (
                    <span className="dash-more-type">{extraTypeOf(item)}</span>
                  )}
                </span>
                <span
                  className={
                    item.reasonName === null
                      ? 'dash-more-reason dash-more-reason-none'
                      : 'dash-more-reason'
                  }
                >
                  {describeReason(item)}
                </span>
                <span className="dash-more-elapsed">{formatElapsed(item.elapsedMinutes)}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    )}
  </Dialog>
);

export const StoppedPanel = (props: EquipmentPanelProps) => {
  const [openedId, setOpenedId] = useState<number | null>(null);
  const [moreCode, setMoreCode] = useState<DashboardEquipmentStatusCode | null>(null);
  const pointerInput = usePointerInput();
  const blocked = gate(props);
  const { view } = props;

  const body = (() => {
    if (blocked !== null || view === null) return blocked;

    const stopped = toStoppedItems(view.items);
    if (stopped.length === 0) {
      return <EmptyLine text={t.stoppedEmpty} />;
    }

    const opened = view.items.find((item) => item.equipmentId === openedId) ?? null;
    const openTile = (target: EquipmentItemView): void => {
      setOpenedId(target.equipmentId);
    };
    const groups = EQUIPMENT_STATUS_ORDER.filter((code) => code !== 'RUNNING').map((code) => ({
      code,
      rows: stopped.filter((item) => item.statusCode === code),
    }));

    const moreGroup = groups.find((group) => group.code === moreCode);
    const moreRows = moreGroup === undefined ? [] : moreGroup.rows.slice(STOPPED_GROUP_SHOWN);

    return (
      <>
        <div className="dash-stopped">
          <div className="dash-stopped-colhead" aria-hidden="true">
            <span>{t.stoppedElapsedColumn}</span>
          </div>
          {groups.map(({ code, rows }) => {
            const shown = Math.min(STOPPED_GROUP_SHOWN, rows.length);
            const hidden = rows.length - shown;

            return (
              <section key={code} className="dash-stopped-group" aria-label={t.status[code]}>
                <div className="dash-stopped-head">
                  <StatusChip statusCode={code} />
                  <span className="dash-stopped-count">{t.countOf(formatFigure(rows.length))}</span>
                </div>
                {rows.length > 0 && (
                  <ul
                    className="dash-stopped-list"
                    aria-label={t.stoppedGroupCaption(t.status[code])}
                  >
                    {rows.slice(0, shown).map((item, rowIndex) => (
                      <li key={item.equipmentId} className="dash-stopped-row">
                        <button
                          type="button"
                          className="dash-stopped-button"
                          {...pointerFocusProps(pointerInput)}
                          aria-label={`${t.openDetail(equipmentNameOf(item))} · ${describeReason(item)} · ${formatElapsed(item.elapsedMinutes)}`}
                          onClick={() => {
                            openTile(item);
                          }}
                        >
                          <span className="dash-stopped-code">{equipmentNameOf(item)}</span>
                          <span className="dash-stopped-meta">
                            {extraTypeOf(item) !== null && (
                              <>
                                <span className="dash-stopped-type">{extraTypeOf(item)}</span>
                                {' · '}
                              </>
                            )}
                            <span
                              className={
                                item.reasonName === null
                                  ? 'dash-stopped-reason dash-stopped-reason-none'
                                  : 'dash-stopped-reason'
                              }
                            >
                              {describeReason(item)}
                            </span>
                          </span>
                        </button>
                        <span className="dash-stopped-elapsed" aria-hidden="true">
                          {formatElapsed(item.elapsedMinutes)}
                        </span>
                        {rowIndex === 0 && hidden > 0 && (
                          <Button
                            variant="text"
                            size="sm"
                            className="dash-stopped-more"
                            trailingIcon={
                              <Icon name="chevron_right" size={18} aria-hidden="true" />
                            }
                            onClick={() => {
                              setMoreCode(code);
                            }}
                          >
                            {t.stoppedMore(formatFigure(hidden))}
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
        <StoppedMoreDialog
          statusCode={moreRows.length > 0 ? moreCode : null}
          items={moreRows}
          onClose={() => {
            setMoreCode(null);
          }}
          onOpenRow={openTile}
          pointerInput={pointerInput}
        />
        <EquipmentDetailDialog
          item={opened}
          onClose={() => {
            setOpenedId(null);
          }}
        />
      </>
    );
  })();

  return (
    <Panel title={t.stoppedTitle} tag={t.tagLive} className="dash-fit dash-stopped-panel">
      {body}
    </Panel>
  );
};
