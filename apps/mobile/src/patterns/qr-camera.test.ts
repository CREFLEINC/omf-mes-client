import { beforeEach, describe, expect, it, vi } from 'vitest';

const plugin = vi.hoisted(() => ({
  listeners: 0,
  scans: 0,
  stops: 0,
  startFails: false,
  emit: null as ((event: { barcodes: { rawValue?: string }[] }) => void) | null,
  emitError: null as ((event: { message: string }) => void) | null,
}));

vi.mock('@capacitor-mlkit/barcode-scanning', () => ({
  BarcodeFormat: { QrCode: 'QR_CODE' },
  BarcodeScanner: {
    isSupported: () => Promise.resolve({ supported: true }),
    requestPermissions: () => Promise.resolve({ camera: 'granted' }),
    addListener: (event: string, listener: (payload: never) => void) => {
      plugin.listeners += 1;

      if (event === 'scanError') {
        plugin.emitError = listener as unknown as (payload: { message: string }) => void;
      } else {
        plugin.emit = listener as unknown as (payload: {
          barcodes: { rawValue?: string }[];
        }) => void;
      }

      return Promise.resolve({
        remove: () => {
          plugin.listeners -= 1;
          return Promise.resolve();
        },
      });
    },
    startScan: () => {
      if (plugin.startFails) {
        return Promise.reject(new Error('카메라를 열지 못했습니다'));
      }
      plugin.scans += 1;
      return Promise.resolve();
    },
    stopScan: () => {
      plugin.stops += 1;
      return Promise.resolve();
    },
  },
}));

const { createMlkitQrCamera } = await import('./qr-camera');

beforeEach(() => {
  plugin.listeners = 0;
  plugin.scans = 0;
  plugin.stops = 0;
  plugin.startFails = false;
  plugin.emit = null;
  plugin.emitError = null;
});

describe('QR 카메라 어댑터', () => {
  it('읽은 값을 그대로 넘긴다', async () => {
    const read = vi.fn();
    await createMlkitQrCamera().open(read);

    plugin.emit?.({ barcodes: [{ rawValue: 'SYN-TOKEN' }] });

    expect(read).toHaveBeenCalledWith('SYN-TOKEN');
  });

  it('빈 값이나 값 없는 코드는 넘기지 않는다', async () => {
    const read = vi.fn();
    await createMlkitQrCamera().open(read);

    plugin.emit?.({ barcodes: [{ rawValue: '' }, {}] });

    expect(read).not.toHaveBeenCalled();
  });

  it('닫으면 듣는 것과 미리보기를 함께 거둔다', async () => {
    const close = await createMlkitQrCamera().open(vi.fn());

    expect(plugin.listeners).toBe(2);
    await close();

    expect(plugin.listeners).toBe(0);
    expect(plugin.stops).toBe(1);
  });

  it('스캐너가 낸 오류를 부르는 쪽에 알린다', async () => {
    const fail = vi.fn();
    await createMlkitQrCamera().open(vi.fn(), fail);

    plugin.emitError?.({ message: '카메라를 쓸 수 없습니다' });

    expect(fail).toHaveBeenCalledWith('카메라를 쓸 수 없습니다');
  });

  it('미리보기를 열지 못하면 듣는 것도 남기지 않는다', async () => {
    plugin.startFails = true;

    await expect(createMlkitQrCamera().open(vi.fn())).rejects.toThrow();
    expect(plugin.listeners).toBe(0);
  });
});
