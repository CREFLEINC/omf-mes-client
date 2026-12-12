import { Chip, Skeleton } from '@crefle/web-ui';
import type { DashboardProduction } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { cardPathOf, type CardRouteTable } from './card-routes';
import { toDelta } from './delta';
import type { EquipmentView } from './equipment';
import { EQUIPMENT_STATUS_TONE } from './equipment-panel';
import { formatFigure, type DashboardCardView } from './types';
import { useSingleDay } from './period';
import { DeltaMark, InfoTip, KpiTile } from './viz';

const t = messages.dashboard;
const k = messages.dashboard.kpi;

const MAIN_CARDS = ['AVAILABILITY_RATE', 'PRODUCTION_QTY'] as const;
const AUX_ORDER = ['PERFORMANCE_RATE', 'YIELD_RATE', 'OEE', 'UNHANDLED_ALARM'];
const ESTIMATED_CARDS = ['PERFORMANCE_RATE', 'OEE'];

export const cardValueText = (card: DashboardCardView | undefined): string => {
  if (card === undefined) return k.none;
  if (card.valueStatusCode === 'NOT_YET') return t.cards.notYet;

  return formatFigure(card.value);
};

export const serverNoteOf = (card: DashboardCardView | undefined): string | undefined =>
  card?.note === null || card?.note === undefined || card.note.trim() === ''
    ? undefined
    : card.note;

const cardDeltaOf = (card: DashboardCardView | undefined, singleDay = true) =>
  card === undefined || card.valueStatusCode === 'NOT_YET'
    ? undefined
    : toDelta(card.deltaRatio, singleDay);

const LOWER_IS_BETTER: readonly DashboardCardView['cardCode'][] = ['UNHANDLED_ALARM'];

const CardDeltaLine = ({ card }: { card: DashboardCardView | undefined }) => {
  const singleDay = useSingleDay();
  const delta = cardDeltaOf(card, singleDay);
  if (card === undefined || delta === undefined) return null;
  const mark = (
    <DeltaMark direction={delta.direction} lowerIsBetter={LOWER_IS_BETTER.includes(card.cardCode)}>
      {delta.mark}
    </DeltaMark>
  );

  return delta.direction === 'flat' ? (
    mark
  ) : (
    <>
      {singleDay ? t.cards.deltaBase : t.cards.deltaBasePeriod} {mark}
    </>
  );
};

export const cardNoteLines = (card: DashboardCardView | undefined): string[] => {
  if (card === undefined) return [];
  const lines: string[] = [];
  if (card.valueStatusCode === 'PARTIAL' && card.excludedCount !== null) {
    lines.push(t.cards.excluded(card.excludedCount));
  }

  return lines;
};

export const availabilityBasis = (card: DashboardCardView | undefined): string | undefined => {
  const note = serverNoteOf(card);
  if (note === undefined) return undefined;
  const count = /(\d[\d,]*)\s*대/.exec(note)?.[1];

  return count === undefined
    ? k.availabilityBasis
    : `${k.availabilityBasis} · ${k.workedEquipment(count)}`;
};

export const auxLabelOf = (card: DashboardCardView): string => {
  switch (card.cardCode) {
    case 'PERFORMANCE_RATE':
      return k.performance;
    case 'OEE':
      return k.oee;
    case 'UNHANDLED_ALARM':
      return k.myUnreadAlerts;
    case 'YIELD_RATE':
      return k.yieldRate;
    default:
      return card.label;
  }
};

export const auxInfoOf = (card: DashboardCardView): string | undefined => {
  switch (card.cardCode) {
    case 'PERFORMANCE_RATE':
      return k.performanceTip;
    case 'OEE':
      return k.oeeTip;
    case 'UNHANDLED_ALARM':
      return k.myUnreadAlertsTip;
    default:
      return serverNoteOf(card);
  }
};

const unitOf = (card: DashboardCardView | undefined): string | undefined => {
  if (card === undefined || card.valueStatusCode === 'NOT_YET') return undefined;
  if (card.cardCode === 'UNHANDLED_ALARM') return k.alertUnit;
  return card.unit ?? undefined;
};

const Linked = ({
  path,
  label,
  children,
}: {
  path: string | null;
  label: string;
  children: ReactNode;
}) =>
  path === null ? (
    children
  ) : (
    <Link className="kpi-card-link" to={path} aria-label={t.cards.openHint(label)}>
      {children}
    </Link>
  );

const qtyOrNone = (value: number | null | undefined): string =>
  value === null || value === undefined ? k.none : formatFigure(value);

export interface OverviewKpisProps {
  cards: DashboardCardView[];
  equipment: EquipmentView | null;
  production: DashboardProduction | null;
  isLoading: boolean;
  axes: URLSearchParams;
  routes: CardRouteTable;
}

export const OverviewKpis = ({
  cards,
  equipment,
  production,
  isLoading,
  axes,
  routes,
}: OverviewKpisProps) => {
  const dayTag = useSingleDay() ? k.tagToday : k.tagPeriod;
  if (isLoading) return <Skeleton variant="rect" height="7rem" />;

  const byCode = new Map(cards.map((card) => [card.cardCode, card]));
  const availability = byCode.get('AVAILABILITY_RATE');
  const productionQty = byCode.get('PRODUCTION_QTY');
  const calendarMissing =
    availability?.valueStatusCode === 'NOT_YET' &&
    availability.notYetReasonCode === 'CALENDAR_UNRESOLVED';
  const auxCards = [
    ...AUX_ORDER.flatMap((code) => {
      const card = byCode.get(code);
      return card === undefined ? [] : [card];
    }),
    ...cards.filter(
      (card) =>
        !AUX_ORDER.includes(card.cardCode) &&
        !(MAIN_CARDS as readonly string[]).includes(card.cardCode),
    ),
  ];
  const running = equipment?.statusCounts.find((entry) => entry.statusCode === 'RUNNING')?.count;
  const pathOf = (card: DashboardCardView | undefined): string | null =>
    card === undefined ? null : cardPathOf(card.cardCode, axes, routes);

  return (
    <div className="dash-kpis dash-kpis-overview">
      <div className="dash-kpi-main">
        <KpiTile
          label={k.runningOfTotal}
          tag={k.tagLive}
          value={
            equipment === null || running === undefined
              ? k.none
              : `${formatFigure(running)} / ${formatFigure(equipment.totalCount)}`
          }
          unit={equipment === null ? undefined : t.equipment.countUnit}
        >
          {equipment !== null && (
            <span className="dash-tag-row">
              {equipment.statusCounts
                .filter((entry) => entry.statusCode !== 'RUNNING')
                .map((entry) => (
                  <Chip
                    key={entry.statusCode}
                    size="sm"
                    status={entry.count === 0 ? 'idle' : EQUIPMENT_STATUS_TONE[entry.statusCode]}
                  >
                    {`${t.equipment.status[entry.statusCode]} ${formatFigure(entry.count)}`}
                  </Chip>
                ))}
            </span>
          )}
        </KpiTile>

        <Linked path={pathOf(availability)} label={k.availability}>
          <KpiTile
            label={k.availability}
            info={calendarMissing ? k.availabilityCalendarMissingTip : k.availabilityTip}
            tag={dayTag}
            value={calendarMissing ? k.availabilityCalendarMissing : cardValueText(availability)}
            unit={unitOf(availability)}
          >
            {availabilityBasis(availability) !== undefined && (
              <span>{availabilityBasis(availability)}</span>
            )}
            {cardDeltaOf(availability) !== undefined && (
              <span>
                <CardDeltaLine card={availability} />
              </span>
            )}
            {cardNoteLines(availability).map((line) => (
              <span key={line}>{line}</span>
            ))}
          </KpiTile>
        </Linked>

        <Linked path={pathOf(productionQty)} label={k.productionQty}>
          <KpiTile
            label={k.productionQty}
            info={serverNoteOf(productionQty)}
            tag={dayTag}
            value={cardValueText(productionQty)}
            unit={unitOf(productionQty)}
          >
            <span>{k.defectLine(qtyOrNone(production?.ngQty))}</span>
            {cardDeltaOf(productionQty) !== undefined && (
              <span>
                <CardDeltaLine card={productionQty} />
              </span>
            )}
            {cardNoteLines(productionQty).map((line) => (
              <span key={line}>{line}</span>
            ))}
          </KpiTile>
        </Linked>

        <KpiTile
          label={k.defectRate}
          info={k.defectRateTip}
          tag={dayTag}
          value={qtyOrNone(production?.defectRate)}
          unit={production?.defectRate === null || production === null ? undefined : '%'}
        >
          <span>{k.defectRateNote}</span>
        </KpiTile>
      </div>

      <dl className="dash-kpi-aux">
        {auxCards.map((card) => {
          const label = auxLabelOf(card);
          const info = auxInfoOf(card);

          return (
            <div key={card.cardCode} className="dash-kpi-aux-row">
              <dt>
                {label}
                {ESTIMATED_CARDS.includes(card.cardCode) && (
                  <span className="dash-kpi-aux-tag">{k.estimated}</span>
                )}
                {info !== undefined && <InfoTip label={t.viz.infoLabel(label)} content={info} />}
              </dt>
              <dd>
                <Linked path={pathOf(card)} label={label}>
                  {cardValueText(card)}
                  {unitOf(card) !== undefined && (
                    <span className="dash-kpi-unit">{unitOf(card)}</span>
                  )}
                </Linked>
              </dd>
              {card.cardCode === 'UNHANDLED_ALARM' && (
                <dd className="dash-kpi-aux-note">{k.allPlants}</dd>
              )}
              {cardDeltaOf(card) !== undefined && (
                <dd className="dash-kpi-aux-note">
                  <CardDeltaLine card={card} />
                </dd>
              )}
              {cardNoteLines(card).map((line) => (
                <dd key={line} className="dash-kpi-aux-note">
                  {line}
                </dd>
              ))}
            </div>
          );
        })}
        <div className="dash-kpi-aux-row">
          <dt>{k.totalDefect}</dt>
          <dd className={(production?.ngQty ?? 0) > 0 ? 'dash-tone-error' : undefined}>
            {qtyOrNone(production?.ngQty)}
            {production !== null && <span className="dash-kpi-unit">EA</span>}
          </dd>
        </div>
      </dl>
    </div>
  );
};
