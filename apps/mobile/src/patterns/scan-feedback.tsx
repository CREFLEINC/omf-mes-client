import { Haptics, NotificationType } from '@capacitor/haptics';
import { useEffect, useState } from 'react';

import './scan-feedback.css';

export type ScanSignal = 'confirm' | 'warn' | 'reject';

interface Beep {
  hz: number;
  at: number;
  sec: number;
}

const GAIN = 0.2;

const TONES: Record<ScanSignal, Beep[]> = {
  confirm: [
    { hz: 1320, at: 0, sec: 0.06 },
    { hz: 1320, at: 0.1, sec: 0.06 },
  ],
  warn: [{ hz: 660, at: 0, sec: 0.12 }],
  reject: [{ hz: 220, at: 0, sec: 0.18 }],
};

const HAPTICS: Record<ScanSignal, NotificationType> = {
  confirm: NotificationType.Success,
  warn: NotificationType.Warning,
  reject: NotificationType.Error,
};

type AudioContextCtor = typeof AudioContext;

const resolveAudioContext = (): AudioContextCtor | undefined =>
  (window as unknown as { AudioContext?: AudioContextCtor; webkitAudioContext?: AudioContextCtor })
    .AudioContext ??
  (window as unknown as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext;

const playTone = (beeps: Beep[]): void => {
  const Ctor = resolveAudioContext();

  if (Ctor === undefined) {
    return;
  }

  try {
    const context = new Ctor();
    const gain = context.createGain();
    gain.gain.value = GAIN;
    gain.connect(context.destination);

    beeps.forEach((beep, index) => {
      const oscillator = context.createOscillator();
      oscillator.frequency.value = beep.hz;
      oscillator.connect(gain);
      oscillator.start(context.currentTime + beep.at);
      oscillator.stop(context.currentTime + beep.at + beep.sec);

      if (index === beeps.length - 1) {
        oscillator.onended = () => {
          void context.close();
        };
      }
    });
  } catch {
    return;
  }
};

const vibrate = (signal: ScanSignal): void => {
  try {
    void Haptics.notification({ type: HAPTICS[signal] }).catch(() => undefined);
  } catch {
    return;
  }
};

type FlashListener = (signal: ScanSignal) => void;

const flashListeners = new Set<FlashListener>();

export const signal = (kind: ScanSignal): void => {
  playTone(TONES[kind]);
  vibrate(kind);

  for (const listener of flashListeners) {
    listener(kind);
  }
};

const FLASH_MS: Record<ScanSignal, number> = { confirm: 400, warn: 0, reject: 700 };

export const ScanFlashHost = () => {
  const [flash, setFlash] = useState<{ kind: ScanSignal; id: number } | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;

    const listener: FlashListener = (kind) => {
      if (FLASH_MS[kind] === 0) {
        return;
      }

      clearTimeout(timer);
      setFlash((current) => ({ kind, id: (current?.id ?? 0) + 1 }));
      timer = setTimeout(() => {
        setFlash(null);
      }, FLASH_MS[kind]);
    };

    flashListeners.add(listener);

    return () => {
      clearTimeout(timer);
      flashListeners.delete(listener);
    };
  }, []);

  if (flash === null) {
    return null;
  }

  return (
    <div
      key={flash.id}
      className={`scan-flash scan-flash--${flash.kind}`}
      data-signal={flash.kind}
      aria-hidden="true"
    />
  );
};
