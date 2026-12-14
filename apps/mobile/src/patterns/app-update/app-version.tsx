import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';

import { useProvidedAppUpdater, type AppUpdater } from './native';
import './app-version.css';

const versionNameKey = ['mobile-release', 'current-version-name'] as const;

const VersionLine = ({ updater }: { updater: AppUpdater }) => {
  const { data } = useQuery({
    queryKey: versionNameKey,
    queryFn: () => updater.currentVersionName().catch(() => null),
    staleTime: Infinity,
  });

  if (data === undefined || data === null) return null;

  return <p className="app-version">{messages.shellHome.version(data)}</p>;
};

export const AppVersion = () => {
  const updater = useProvidedAppUpdater();

  return updater === null ? null : <VersionLine updater={updater} />;
};
