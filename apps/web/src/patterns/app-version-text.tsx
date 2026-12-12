import { messages } from '@omf-mes/i18n';

import { readAppVersion } from './app-version';

const t = messages.shellNav;

interface AppVersionTextProps {
  className: string;
}

export const AppVersionText = ({ className }: AppVersionTextProps) => {
  const appVersion = readAppVersion();

  if (appVersion.kind === 'dev') {
    return <span className={className}>{t.version.dev}</span>;
  }

  return (
    <span className={className} aria-label={t.version.release(appVersion.version)}>
      {appVersion.version}
    </span>
  );
};
