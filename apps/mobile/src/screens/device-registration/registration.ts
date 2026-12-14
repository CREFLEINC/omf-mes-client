import { useCallback, useEffect, useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { useDeviceRegistration } from '../../patterns/device-registration';
import { useOnlineStatus, useServerReachable } from '../../patterns/online-status';
import { toApiError } from '../../patterns/request';
import { rememberPlant } from '../../patterns/plant';
import { createMlkitQrCamera, type QrCamera } from '../../patterns/qr-camera';
import { readTerminalClaims } from '../../patterns/token-claims';
import { confirmTerminalRegistration } from './confirm-registration';
import { fetchWorkerDirectory, saveWorkerDirectory } from './directory';
import { MOBILE_TERMINAL_TYPE, verifyTerminalToken, type RegisteredTerminal } from './terminal';

export type RegistrationPhase =
  | 'offline'
  | 'preparing'
  | 'unsupported'
  | 'camera-failed'
  | 'denied'
  | 'scanning'
  | 'receiving'
  | 'rejected'
  | 'wrong-type'
  | 'registered';

export interface RegistrationFlow {
  phase: RegistrationPhase;
  terminal: RegisteredTerminal | null;
  retry: () => void;
  finish: () => void;
  submitCode: (value: string) => void;
  startCamera: () => void;
  showManualEntry: () => void;
  cameraEnabled: boolean;
}

export interface RegistrationFlowOptions {
  camera?: QrCamera;
}

export const useRegistrationFlow = ({ camera }: RegistrationFlowOptions = {}): RegistrationFlow => {
  const online = useOnlineStatus();
  const reachable = useServerReachable();
  const { register } = useDeviceRegistration();
  const { client } = useApiClient();

  const [phase, setPhase] = useState<RegistrationPhase>('preparing');
  const [terminal, setTerminal] = useState<RegisteredTerminal | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [cameraEnabled, setCameraEnabled] = useState(true);
  const busyRef = useRef(false);
  const unreachedRef = useRef(false);
  const closeRef = useRef<(() => Promise<void>) | null>(null);
  const acknowledgeRef = useRef<(() => void) | null>(null);
  const cameraRef = useRef<QrCamera | null>(null);
  cameraRef.current ??= camera ?? createMlkitQrCamera();

  const stopCamera = useCallback(() => {
    const close = closeRef.current;
    closeRef.current = null;
    void close?.().catch(() => undefined);
  }, []);

  const retry = useCallback(() => {
    stopCamera();
    busyRef.current = false;
    unreachedRef.current = false;
    setTerminal(null);
    setPhase('preparing');
    setCameraEnabled(true);
    setAttempt((count) => count + 1);
  }, [stopCamera]);

  const startCamera = useCallback(() => {
    if (!online || busyRef.current) return;
    setPhase('preparing');
    setCameraEnabled(true);
    setAttempt((count) => count + 1);
  }, [online]);

  const showManualEntry = useCallback(() => {
    stopCamera();
    setCameraEnabled(false);
    setPhase((current) =>
      current === 'denied' ||
      current === 'unsupported' ||
      current === 'camera-failed' ||
      current === 'rejected' ||
      current === 'wrong-type'
        ? current
        : 'preparing',
    );
  }, [stopCamera]);

  const acceptCode = useCallback(
    (input: string, manual: boolean) => {
      if (busyRef.current) return;
      if (manual) {
        stopCamera();
        setCameraEnabled(false);
      }

      const value = input.trim();
      const claims = readTerminalClaims(value);
      if (claims === null) {
        if (manual) setPhase('rejected');
        return;
      }
      if (!online) {
        setPhase('offline');
        return;
      }

      busyRef.current = true;
      stopCamera();
      setTerminal(null);
      setPhase('receiving');

      void (async () => {
        const verified = await verifyTerminalToken(client, claims.terminalId, value);
        if (verified.terminalTypeCode !== MOBILE_TERMINAL_TYPE) {
          busyRef.current = false;
          setPhase('wrong-type');
          return;
        }

        await register(
          value,
          async () => {
            if (claims.plantId === null) {
              throw new Error('토큰에 공장이 없어 등록을 확인할 수 없습니다.');
            }

            await rememberPlant(claims.plantId);
            const entries = await fetchWorkerDirectory(client, claims.plantId);
            await saveWorkerDirectory(entries);
            await confirmTerminalRegistration(client, claims.terminalId);
            setTerminal({
              terminalId: claims.terminalId,
              terminalCode: claims.terminalCode,
              plantId: claims.plantId,
            });
          },
          () =>
            new Promise<void>((resolve) => {
              acknowledgeRef.current = resolve;
              setPhase('registered');
            }),
        );
      })().catch((error: unknown) => {
        busyRef.current = false;
        setTerminal(null);
        const unreached = toApiError(error).kind === 'network';
        unreachedRef.current = unreached;
        setPhase(unreached ? 'offline' : 'rejected');
      });
    },
    [client, online, register, stopCamera],
  );

  const finish = useCallback(() => {
    const acknowledge = acknowledgeRef.current;
    acknowledgeRef.current = null;
    acknowledge?.();
  }, []);

  const submitCode = useCallback(
    (value: string) => {
      acceptCode(value, true);
    },
    [acceptCode],
  );

  useEffect(() => {
    if (acknowledgeRef.current !== null) return;

    if (!online) {
      stopCamera();
      setPhase('offline');
      return;
    }

    if (!cameraEnabled) return;

    const qrCamera = cameraRef.current;
    if (qrCamera === null) return;

    let cancelled = false;
    void (async () => {
      try {
        if (!(await qrCamera.isSupported())) {
          if (!cancelled && !busyRef.current) setPhase('unsupported');
          return;
        }
        if (cancelled || busyRef.current) return;
        if ((await qrCamera.requestPermission()) !== 'granted') {
          if (!cancelled && !busyRef.current) setPhase('denied');
          return;
        }

        if (cancelled || busyRef.current) return;
        const close = await qrCamera.open(
          (value) => acceptCode(value, false),
          () => {
            if (cancelled || busyRef.current) return;
            stopCamera();
            setPhase('camera-failed');
          },
        );
        if (cancelled || busyRef.current) {
          await close();
          return;
        }

        closeRef.current = close;
        setPhase('scanning');
      } catch {
        if (!cancelled && !busyRef.current) setPhase('camera-failed');
      }
    })();

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [acceptCode, attempt, cameraEnabled, online, stopCamera]);

  useEffect(() => {
    if (!online || !reachable || phase !== 'offline' || busyRef.current) return;

    if (cameraEnabled) {
      if (!unreachedRef.current) return;
      setAttempt((count) => count + 1);
    }

    unreachedRef.current = false;
    setPhase('preparing');
  }, [cameraEnabled, online, phase, reachable]);

  return {
    phase,
    terminal,
    retry,
    finish,
    submitCode,
    startCamera,
    showManualEntry,
    cameraEnabled,
  };
};
