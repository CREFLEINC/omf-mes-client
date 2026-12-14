import { useEffect } from 'react';

import { useProvidedAppUpdate } from './app-update/use-app-update';
import { askHomeShortcutOnce } from './home-shortcut';

export const useHomeShortcutOnce = (): void => {
  const update = useProvidedAppUpdate();
  const ready = update !== null && update.settled && update.decision.kind !== 'required';

  useEffect(() => {
    if (ready) void askHomeShortcutOnce();
  }, [ready]);
};
