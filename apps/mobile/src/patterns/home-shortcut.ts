import { Capacitor, registerPlugin } from '@capacitor/core';

import { readLocal, writeLocal } from './local-store';

export const HOME_SHORTCUT_ASKED_KEY = 'home-shortcut-asked';

type HomeShortcutResult =
  { requested: true } | { requested: false; reason: 'unsupported' | 'already-pinned' | 'failed' };

interface HomeShortcutPlugin {
  requestHomeShortcut(): Promise<HomeShortcutResult>;
}

const HomeShortcut = registerPlugin<HomeShortcutPlugin>('HomeShortcut');

let asking: Promise<void> | null = null;

const askOnce = async (): Promise<void> => {
  if ((await readLocal(HOME_SHORTCUT_ASKED_KEY)) !== null) return;

  const result = await HomeShortcut.requestHomeShortcut().catch(() => null);

  if (result !== null && !result.requested && result.reason === 'failed') {
    asking = null;
    return;
  }

  await writeLocal(HOME_SHORTCUT_ASKED_KEY, 'asked');
};

export const askHomeShortcutOnce = (): Promise<void> => {
  if (!Capacitor.isNativePlatform() || document.visibilityState !== 'visible') {
    return Promise.resolve();
  }

  asking ??= askOnce().catch(() => undefined);

  return asking;
};
