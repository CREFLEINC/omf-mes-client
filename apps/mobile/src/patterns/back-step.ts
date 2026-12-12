import { App } from '@capacitor/app';
import { useEffect, useRef, useSyncExternalStore } from 'react';

const steps: (() => void)[] = [];

const listeners = new Set<() => void>();

const notify = () => {
  for (const listener of listeners) {
    listener();
  }
};

export const registerBackStep = (step: () => void): (() => void) => {
  steps.push(step);
  notify();

  return () => {
    const at = steps.indexOf(step);

    if (at >= 0) {
      steps.splice(at, 1);
      notify();
    }
  };
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};

const hasBackStep = () => steps.length > 0;

export const useHasBackStep = (): boolean => useSyncExternalStore(subscribe, hasBackStep);

export const runBackStep = (): boolean => {
  const step = steps[steps.length - 1];

  if (step === undefined) {
    return false;
  }

  step();
  return true;
};

export const useBackStep = (active: boolean, onBack: () => void): void => {
  const handler = useRef(onBack);
  handler.current = onBack;

  useEffect(() => {
    if (!active) {
      return;
    }

    return registerBackStep(() => {
      handler.current();
    });
  }, [active]);
};

const EXIT_PATHS = new Set(['/', '/screens']);

export const listenBackButton = (onExit: () => void): (() => void) => {
  const handle = App.addListener('backButton', () => {
    if (runBackStep()) {
      return;
    }

    if (EXIT_PATHS.has(window.location.pathname)) {
      onExit();
      return;
    }

    window.history.back();
  });

  return () => {
    void handle.then((listener) => {
      listener.remove();
    });
  };
};

export const exitApp = (): void => {
  void App.exitApp();
};
