import { useEffect, useSyncExternalStore } from 'react';

import { useProvidedAppUpdate } from './app-update/use-app-update';
import { askHomeShortcutOnce } from './home-shortcut';

const subscribeVisibility = (onChange: () => void) => {
  document.addEventListener('visibilitychange', onChange);

  return () => {
    document.removeEventListener('visibilitychange', onChange);
  };
};

const isVisible = () => document.visibilityState === 'visible';

export const useHomeShortcutOnce = (): void => {
  const update = useProvidedAppUpdate();
  const visible = useSyncExternalStore(subscribeVisibility, isVisible);
  const ready = visible && update !== null && update.settled && update.decision.kind !== 'required';

  useEffect(() => {
    if (ready) void askHomeShortcutOnce();
  }, [ready]);
};
