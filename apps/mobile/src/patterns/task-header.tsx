import { Icon, IconButton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useState, type ReactNode } from 'react';

import './task-header.css';

const t = messages.taskFlow.header;

export interface TaskHeaderField {
  label: string;
  value: string;
  strong?: boolean;
  caption?: boolean;
  code?: boolean;
}

export interface TaskHeaderProps {
  fields: TaskHeaderField[];
  progress?: { done: number; total: number };
  step?: { index: number; total: number };
  details?: ReactNode;
  action?: { icon: string; label: string; onClick: () => void };
  children?: ReactNode;
}

const MAX_FIELDS = 4;

const kindOf = (field: TaskHeaderField, index: number, fields: TaskHeaderField[]) => {
  if (field.strong === true && fields.findIndex((other) => other.strong === true) === index) {
    return 'title';
  }

  if (field.caption === true) {
    return 'caption';
  }

  return field.code === true ? 'code' : 'value';
};

export const TaskHeader = ({
  fields,
  progress,
  step,
  details,
  action,
  children,
}: TaskHeaderProps) => {
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  const shown = fields.slice(0, MAX_FIELDS);
  const kinds = shown.map((field, index) => kindOf(field, index, shown));
  const pick = (kind: string) => shown.filter((_, index) => kinds[index] === kind);

  const item = (field: TaskHeaderField, className: string, visibleLabel: boolean) => (
    <div key={field.label} className={className}>
      <dt className={visibleLabel ? undefined : 'task-header__hidden'}>{field.label}</dt>
      <dd>{field.value}</dd>
    </div>
  );

  return (
    <div className="task-header" role="group" aria-label={t.label}>
      {step === undefined ? null : (
        <div className="task-header__panel" data-theme="dark">
          <div className="task-header__steps" aria-hidden="true">
            {Array.from({ length: step.total }, (_, index) => (
              <span
                key={index}
                className={
                  index + 1 < step.index
                    ? 'task-header__step task-header__step--done'
                    : index + 1 === step.index
                      ? 'task-header__step task-header__step--current'
                      : 'task-header__step'
                }
              />
            ))}
          </div>
        </div>
      )}

      <div className="task-header__card">
        <div className="task-header__head">
          {children === undefined || pick('title').length > 0 ? (
            <dl className="task-header__title">
              {pick('title').map((field) => item(field, 'task-header__code', false))}
              {pick('caption').map((field) => item(field, 'task-header__caption', false))}
            </dl>
          ) : (
            <div className="task-header__body">{children}</div>
          )}
          {progress === undefined ? null : (
            <p className="task-header__progress">{t.progress(progress.done, progress.total)}</p>
          )}
          {action === undefined ? null : (
            <IconButton
              className="task-header__toggle"
              icon={action.icon}
              size="md"
              aria-label={action.label}
              onClick={action.onClick}
            />
          )}
          {details === undefined ? null : (
            <IconButton
              className="task-header__toggle"
              icon={open ? 'expand_less' : 'expand_more'}
              size="md"
              aria-label={open ? t.less : t.more}
              aria-expanded={open}
              aria-controls={detailsId}
              onClick={() => {
                setOpen((current) => !current);
              }}
            />
          )}
        </div>

        {pick('value').length === 0 ? null : (
          <dl className="task-header__values">
            {pick('value').map((field) => item(field, 'task-header__value', true))}
          </dl>
        )}

        {children === undefined || pick('title').length === 0 ? null : (
          <div className="task-header__extra">{children}</div>
        )}

        {pick('code').length === 0 ? null : (
          <dl className="task-header__codes">
            {pick('code').map((field) => (
              <div key={field.label} className="task-header__lot">
                <dt className="task-header__hidden">{field.label}</dt>
                <dd>
                  <Icon name="qr_code_2" size={16} />
                  <span data-full-lot={field.value}>{field.value}</span>
                </dd>
              </div>
            ))}
          </dl>
        )}

        {details === undefined ? null : (
          <div id={detailsId} className="task-header__details" hidden={!open}>
            {details}
          </div>
        )}
      </div>
    </div>
  );
};
