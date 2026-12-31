import { Badge, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { Link } from 'react-router';

import { AppVersion } from '../patterns/app-update/app-version';
import { UpdateBanner } from '../patterns/app-update/update-banner';
import { useOutbox } from '../patterns/outbox';
import { useResumableTasks } from '../patterns/task-draft';
import { useTerminalWarehouse } from '../patterns/terminal-warehouse';
import { useExpectedInboundCount } from './expected-inbound-count';
import { INBOUND_RECEIPT, MATERIAL_ISSUE, visibleScreens, type HomeScreen } from './home-menu';
import { useWaitingIssueCount } from './waiting-issue-count';
import { countOf, useWorkCounts } from './work-counts';
import './shell-home.css';

const t = messages.shellHome;

const CountBadge = ({ count }: { count: number | undefined }) =>
  count === undefined || count <= 0 ? null : (
    <Badge count={count} max={9} tone="primary" className="shell-home__badge" aria-hidden="true" />
  );

const countLabel = (label: string, count: number | undefined): string | undefined =>
  count === undefined || count <= 0 ? undefined : t.workCount.label(label, count);

const HomeRow = ({
  to,
  label,
  icon,
  count,
}: Pick<HomeScreen, 'to' | 'label' | 'icon'> & { count?: number | undefined }) => (
  <Link to={to} className="shell-home__row" aria-label={countLabel(label, count)}>
    <span className="shell-home__tile-icon">
      <Icon name={icon} size={24} />
    </span>
    <span className="shell-home__text">
      <strong>{label}</strong>
    </span>
    <CountBadge count={count} />
    <Icon name="chevron_right" size={24} className="shell-home__chevron" />
  </Link>
);

export const ShellHome = () => {
  const resumable = useResumableTasks();
  const { pending, rejected } = useOutbox();
  const counts = useWorkCounts();
  const warehouse = useTerminalWarehouse();

  const screens = visibleScreens(warehouse);
  const expectedInbound = useExpectedInboundCount(
    screens.some((screen) => screen.to === INBOUND_RECEIPT),
  );

  const waitingIssues = useWaitingIssueCount(
    screens.some((screen) => screen.to === MATERIAL_ISSUE),
  );
  const countAt = (screen: HomeScreen): number | undefined => {
    if (screen.to === INBOUND_RECEIPT) return expectedInbound;
    if (screen.to === MATERIAL_ISSUE) return waitingIssues;
    return countOf(screen, counts, warehouse?.typeCode);
  };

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

      <ul className="shell-home__rows">
        {screens.map((screen) => (
          <li key={screen.to}>
            <HomeRow
              to={screen.to}
              label={screen.label}
              icon={screen.icon}
              count={countAt(screen)}
            />
          </li>
        ))}
        <li>
          <HomeRow to="/settings" label={t.settings.label} icon="settings" />
        </li>
      </ul>
      <AppVersion />
    </nav>
  );
};
