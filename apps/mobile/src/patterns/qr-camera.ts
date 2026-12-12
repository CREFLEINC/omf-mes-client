import { BarcodeFormat, BarcodeScanner } from '@capacitor-mlkit/barcode-scanning';

export type CameraPermission = 'granted' | 'denied';

export interface QrCamera {
  isSupported(): Promise<boolean>;
  requestPermission(): Promise<CameraPermission>;
  open(
    onRead: (value: string) => void,
    onError?: (message: string) => void,
  ): Promise<() => Promise<void>>;
}

const REGISTRATION_FORMATS = [BarcodeFormat.QrCode];

export const createMlkitQrCamera = (): QrCamera => ({
  isSupported: async () => (await BarcodeScanner.isSupported()).supported,

  requestPermission: async () => {
    const { camera } = await BarcodeScanner.requestPermissions();
    return camera === 'granted' || camera === 'limited' ? 'granted' : 'denied';
  },

  open: async (onRead, onError) => {
    const listener = await BarcodeScanner.addListener('barcodesScanned', (event) => {
      for (const barcode of event.barcodes) {
        if (barcode.rawValue !== undefined && barcode.rawValue !== '') {
          onRead(barcode.rawValue);
        }
      }
    });

    const errors = await BarcodeScanner.addListener('scanError', (event) => {
      onError?.(event.message);
    });

    try {
      await BarcodeScanner.startScan({ formats: REGISTRATION_FORMATS });
    } catch (error) {
      await listener.remove();
      await errors.remove();
      throw error;
    }

    return async () => {
      await listener.remove();
      await errors.remove();
      await BarcodeScanner.stopScan();
    };
  },
});
