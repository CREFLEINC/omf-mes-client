import { Badge, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';
import { Link, Navigate, useParams } from 'react-router';

import { AppVersion } from '../patterns/app-update/app-version';
import { UpdateBanner } from '../patterns/app-update/update-banner';
import { useOutbox } from '../patterns/outbox';
import { useScreenTitle } from '../patterns/screen-title';
import { useResumableTasks } from '../patterns/task-draft';
import {
  areaOf,
  homeAreas,
  isAreaForWarehouse,
  splitByWarehouse,
  visibleScreens,
  type HomeArea,
  type HomeScreen,
} from './home-menu';
import { countOf, sumOf, useTerminalWarehouse, useWorkCounts } from './work-counts';
import './shell-home.css';

const t = messages.shellHome;

const CountBadge = ({ count }: { count: number | undefined }) =>
  count === undefined || count <= 0 ? null : (
    <Badge count={count} max={9} tone="neutral" className="shell-home__badge" aria-hidden="true" />
  );

const countLabel = (label: string, count: number | undefined): string | undefined =>
  count === undefined || count <= 0 ? undefined : t.workCount.label(label, count);

const ScreenRow = ({ screen, count }: { screen: HomeScreen; count: number | undefined }) => (
  <Link to={screen.to} className="shell-home__row" aria-label={countLabel(screen.label, count)}>
    <span className="shell-home__tile-icon">
      <Icon name={screen.icon} size={24} />
    </span>
    <span className="shell-home__text">
      <strong>{screen.label}</strong>
    </span>
    <CountBadge count={count} />
    <Icon name="chevron_right" size={24} className="shell-home__chevron" />
  </Link>
);

const MoreToggle = ({
  label,
  count,
  isOpen,
  onToggle,
}: {
  label: string;
  count: number | undefined;
  isOpen: boolean;
  onToggle: () => void;
}) => (
  <button
    type="button"
    className="shell-home__row shell-home__more"
    aria-expanded={isOpen}
    onClick={onToggle}
  >
    <span className="shell-home__text">
      <strong>{isOpen ? t.areas.fold : label}</strong>
    </span>
    {!isOpen && <CountBadge count={count} />}
    <Icon name={isOpen ? 'expand_less' : 'expand_more'} size={24} className="shell-home__chevron" />
  </button>
);

const AreaTile = ({
  area,
  screens,
  left,
}: {
  area: HomeArea;
  screens: readonly HomeScreen[];
  left: number | undefined;
}) => {
  const hasLeft = left !== undefined && left > 0;

  return (
    <Link
      to={`/screens/${area.id}`}
      className="shell-home__area"
      aria-label={countLabel(area.label, left)}
    >
      <span className="shell-home__tile-icon">
        <Icon name={area.icon} size={24} />
      </span>
      <strong>{area.label}</strong>
      {hasLeft ? (
        <span className="shell-home__area-count shell-home__area-left">
          {t.workCount.left}
          <CountBadge count={left} />
        </span>
      ) : (
        <span className="shell-home__area-count">{t.areas.count(screens.length)}</span>
      )}
      <Icon name="chevron_right" size={24} className="shell-home__chevron" />
    </Link>
  );
};

export const ShellHome = () => {
  const resumable = useResumableTasks();
  const { pending, rejected } = useOutbox();
  const counts = useWorkCounts();
  const warehouse = useTerminalWarehouse();
  const [showOtherAreas, setShowOtherAreas] = useState(false);
  const tiles = homeAreas.map((area) => {
    const screens = visibleScreens(area, warehouse);

    return { area, screens, left: sumOf(screens, counts) };
  });
  const mainTiles = tiles.filter((tile) => isAreaForWarehouse(tile.area, warehouse));
  const otherTiles =
    mainTiles.length === 0 ? [] : tiles.filter((tile) => !mainTiles.includes(tile));
  const shownTiles = mainTiles.length === 0 ? tiles : mainTiles;
  const otherLeft = sumOf(
    otherTiles.flatMap((tile) => tile.screens),
    counts,
  );

  return (
    <nav aria-label={t.label} className="shell-home">
      <UpdateBanner />
      {resumable.length === 0 ? null : (
        <section className="shell-home__group">
          <h2 className="shell-home__hidden">{t.resume.label}</h2>
          <ul className="shell-home__resume">
            {resumable.map((task) => (
              <li key={task.to}>
                <Link
                  to={task.to}
                  className="shell-home__resume-card"
                  aria-label={t.resume.open(task.title)}
                >
                  <span className="shell-home__resume-icon">
                    <Icon name="pending_actions" size={24} />
                  </span>
                  <span className="shell-home__text">
                    <small>{t.resume.label}</small>
                    <strong>{task.title}</strong>
                    <span>{task.summary}</span>
                  </span>
                  <Icon name="chevron_right" size={24} className="shell-home__chevron" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {pending === 0 && rejected.length === 0 ? null : (
        <section className="shell-home__group">
          <h2 className="shell-home__hidden">{t.status.label}</h2>
          <ul className="shell-home__status">
            <li>
              <Link to="/outbox" className="shell-home__stat">
                <Icon name="cloud_upload" size={24} />
                <span className="shell-home__stat-text">
                  <span>{t.status.pending}</span>
                  <strong>{t.status.count(pending)}</strong>
                </span>
              </Link>
            </li>
            <li>
              <Link
                to="/rejections"
                className={
                  rejected.length === 0
                    ? 'shell-home__stat'
                    : 'shell-home__stat shell-home__stat--rejected'
                }
              >
                <Icon name="report" size={24} />
                <span className="shell-home__stat-text">
                  <span>{t.status.rejected}</span>
                  <strong>{t.status.count(rejected.length)}</strong>
                </span>
              </Link>
            </li>
          </ul>
        </section>
      )}

      <section className="shell-home__group">
        <h2>{t.areas.label}</h2>
        <ul className="shell-home__areas">
          {shownTiles.map((tile) => (
            <li key={tile.area.id}>
              <AreaTile {...tile} />
            </li>
          ))}
          {otherTiles.length > 0 && (
            <li>
              <MoreToggle
                label={t.areas.moreAreas(otherTiles.length)}
                count={otherLeft}
                isOpen={showOtherAreas}
                onToggle={() => setShowOtherAreas((value) => !value)}
              />
            </li>
          )}
          {showOtherAreas &&
            otherTiles.map((tile) => (
              <li key={tile.area.id}>
                <AreaTile {...tile} />
              </li>
            ))}
        </ul>
      </section>

      <section className="shell-home__group">
        <h2>{t.settings.device}</h2>
        <ul className="shell-home__areas">
          <li>
            <Link to="/settings" className="shell-home__area">
              <span className="shell-home__tile-icon">
                <Icon name="settings" size={24} />
              </span>
              <strong>{t.settings.label}</strong>
              <Icon name="chevron_right" size={24} className="shell-home__chevron" />
            </Link>
          </li>
        </ul>
      </section>
      <AppVersion />
    </nav>
  );
};

export const HomeAreaScreen = () => {
  const area = areaOf(useParams().area);
  const counts = useWorkCounts();
  const warehouse = useTerminalWarehouse();
  const [showOther, setShowOther] = useState(false);
  useScreenTitle(area?.label ?? t.label);

  if (area === undefined) {
    return <Navigate to="/screens" replace />;
  }

  const { main, other } = splitByWarehouse(visibleScreens(area, warehouse), warehouse?.typeCode);
  const row = (screen: HomeScreen) => (
    <li key={screen.to}>
      <ScreenRow screen={screen} count={countOf(screen, counts)} />
    </li>
  );

  return (
    <nav aria-label={area.label} className="shell-home shell-home--fit">
      <ul className="shell-home__rows">
        {main.map(row)}
        {other.length > 0 && (
          <li>
            <MoreToggle
              label={t.areas.moreScreens(other.length)}
              count={sumOf(other, counts)}
              isOpen={showOther}
              onToggle={() => setShowOther((value) => !value)}
            />
          </li>
        )}
        {showOther && other.map(row)}
      </ul>
    </nav>
  );
};
