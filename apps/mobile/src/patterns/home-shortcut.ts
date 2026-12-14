import { Capacitor, registerPlugin } from '@capacitor/core';
import { useEffect } from 'react';

import { readLocal, writeLocal } from './local-store';

export const HOME_SHORTCUT_ASKED_KEY = 'home-shortcut-asked';

interface HomeShortcutPlugin {
  requestHomeShortcut(): Promise<{ requested: boolean }>;
}

const HomeShortcut = registerPlugin<HomeShortcutPlugin>('HomeShortcut');

let asking: Promise<void> | null = null;

const askOnce = async (): Promise<void> => {
  if ((await readLocal(HOME_SHORTCUT_ASKED_KEY)) !== null) return;

  await writeLocal(HOME_SHORTCUT_ASKED_KEY, 'asked');
  await HomeShortcut.requestHomeShortcut();
};

export const askHomeShortcutOnce = (): Promise<void> => {
  if (!Capacitor.isNativePlatform()) return Promise.resolve();

  asking ??= askOnce().catch(() => undefined);

  return asking;
};

export const useHomeShortcutOnce = (): void => {
  useEffect(() => {
    void askHomeShortcutOnce();
  }, []);
};
