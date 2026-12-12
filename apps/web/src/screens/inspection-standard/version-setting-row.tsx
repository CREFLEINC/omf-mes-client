import { TextArea } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import type { VersionFormValues } from './types';
import type { GuideTextField } from './version-summary';

const t = messages.inspectionStandard;

export interface VersionSettingRowProps {
  title: string;
  summary?: string;
  action?: ReactNode;
  children?: ReactNode;
  plain?: boolean;
}

export const VersionSettingRow = ({
  title,
  summary,
  action,
  children,
  plain = false,
}: VersionSettingRowProps) => (
  <div className={`inspection-standard-setting-row${plain ? ' is-plain' : ''}`}>
    <div className="inspection-standard-setting-head">
      <div className="inspection-standard-setting-toggle">
        <span className="inspection-standard-setting-text">
          <span className="inspection-standard-setting-title">{title}</span>
          {summary !== undefined && (
            <span className="inspection-standard-setting-summary">{summary}</span>
          )}
        </span>
      </div>
      {action}
    </div>
    {children !== undefined && <div className="inspection-standard-setting-body">{children}</div>}
  </div>
);

export const GUIDE_TEXT_MAX = 3000;

export const VersionGuideRow = ({
  values,
  edit,
  banner,
}: {
  values: VersionFormValues;
  edit?: { onChange: (text: string) => void };
  banner?: ReactNode;
}) => {
  const field: GuideTextField = 'guideText';
  const text = values[field];
  const isTooLong = text.trim().length > GUIDE_TEXT_MAX;

  return (
    <VersionSettingRow title={t.versionSection.rowGuide}>
      {banner}
      {edit !== undefined ? (
        <TextArea
          className="inspection-standard-guide-input"
          aria-label={t.fields[field]}
          value={text}
          rows={4}
          maxLength={GUIDE_TEXT_MAX}
          fullWidth
          onChange={(event) => edit.onChange(event.target.value)}
          error={isTooLong ? t.versionSection.guideTooLong(GUIDE_TEXT_MAX) : undefined}
        />
      ) : text.trim() === '' ? (
        <p className="inspection-standard-setting-empty">{t.versionSection.guideNoneTitle}</p>
      ) : (
        <p className="inspection-standard-guide-text">{text}</p>
      )}
    </VersionSettingRow>
  );
};
