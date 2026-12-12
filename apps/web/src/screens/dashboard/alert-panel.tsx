import { Button, Icon, Skeleton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { Link, useNavigate } from 'react-router';

import { formatPlantDateTime } from '../../patterns/plant-time';
import { describeEvent, type EventEntry } from '../notification-center/lookups';
import type { DashboardAlertView } from './types';
import { EmptyLine } from './viz';

const t = messages.dashboard;

const NOTIFICATION_EVENT_KEY = 'ev';

export const NOTIFICATION_CENTER_PATH = '/notification/center';

export const alertPathOf = (eventCode: string): string => {
  if (eventCode === '') return NOTIFICATION_CENTER_PATH;

  const query = new URLSearchParams({ [NOTIFICATION_EVENT_KEY]: eventCode });

  return `${NOTIFICATION_CENTER_PATH}?${query.toString()}`;
};

export const describeMessage = (message: string): string =>
  message.trim() === '' ? t.alerts.emptyMessage : message;

export const alertTitleOf = (eventCode: string, entries: readonly EventEntry[]): string => {
  const label = describeEvent(eventCode, entries);

  return label === eventCode ? t.alerts.unknownEvent : label;
};

export const alertTimeOf = (view: DashboardAlertView): string =>
  formatPlantDateTime(view.occurredAt) ?? view.occurredAtText;

export const ALERT_PREVIEW_COUNT = 3;

export interface AlertPanelProps {
  views: DashboardAlertView[];
  events: readonly EventEntry[];
  isLoading: boolean;
}

export const AlertPanel = ({ views, events, isLoading }: AlertPanelProps) => {
  if (isLoading) return <Skeleton variant="rect" height="10rem" />;

  if (views.length === 0) {
    return <EmptyLine live text={t.alerts.empty} />;
  }

  return (
    <ul className="dash-alert-list">
      {views.slice(0, ALERT_PREVIEW_COUNT).map((view) => {
        const message = describeMessage(view.message);
        const location = view.locationPath?.trim() ?? '';

        return (
          <li key={view.notificationId}>
            <Link className="dash-alert-link" to={alertPathOf(view.eventCode)}>
              <span className="dash-alert-head">
                <span className="dash-alert-title">{alertTitleOf(view.eventCode, events)}</span>
                <time className="dash-alert-time" dateTime={view.occurredAt}>
                  {alertTimeOf(view)}
                </time>
              </span>
              <span className="dash-alert-message" title={message}>
                {message}
              </span>
              {location !== '' && <span className="dash-alert-location">{location}</span>}
            </Link>
          </li>
        );
      })}
    </ul>
  );
};

export const AlertCenterButton = () => {
  const navigate = useNavigate();

  return (
    <Button
      variant="text"
      size="sm"
      className="dash-panel-action"
      trailingIcon={<Icon name="arrow_forward" size={16} />}
      onClick={() => {
        void navigate(NOTIFICATION_CENTER_PATH);
      }}
    >
      {t.alerts.openCenter}
    </Button>
  );
};
