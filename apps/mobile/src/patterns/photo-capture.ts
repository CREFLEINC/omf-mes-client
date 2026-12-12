import { Capacitor } from '@capacitor/core';
import { Camera, type MediaResult } from '@capacitor/camera';

export class CameraPermissionDenied extends Error {
  constructor() {
    super('카메라 권한이 없습니다.');
    this.name = 'CameraPermissionDenied';
  }
}

export interface CapturedPhoto {
  fileName: string;
  mimeType: string;
  data: string;
  previewUrl: string;
  byteLength: number;
}

const TARGET_WIDTH = 1280;
const QUALITY = 70;

const ensureCameraPermission = async (): Promise<void> => {
  const current = await Camera.checkPermissions();
  if (current.camera === 'granted') {
    return;
  }

  const requested = await Camera.requestPermissions({ permissions: ['camera'] });
  if (requested.camera !== 'granted') {
    throw new CameraPermissionDenied();
  }
};

export const capturePhoto = async (): Promise<MediaResult> => {
  await ensureCameraPermission();
  return Camera.takePhoto({
    correctOrientation: true,
    targetWidth: TARGET_WIDTH,
    quality: QUALITY,
  });
};

const toBase64 = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => {
      reject(new Error('사진을 읽지 못했습니다.'));
    };
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      resolve(result.slice(result.indexOf(',') + 1));
    };
    reader.readAsDataURL(blob);
  });

export const readCapturedPhoto = async (result: MediaResult): Promise<CapturedPhoto> => {
  const source = result.uri ?? result.webPath;

  if (source === undefined) {
    throw new Error('사진 파일을 찾지 못했습니다.');
  }

  const url = Capacitor.convertFileSrc(source);
  const blob = await (await fetch(url)).blob();
  const mimeType = blob.type === '' ? 'image/jpeg' : blob.type;

  return {
    fileName: `photo-${String(Date.now())}.${mimeType.endsWith('png') ? 'png' : 'jpg'}`,
    mimeType,
    data: await toBase64(blob),
    previewUrl: url,
    byteLength: blob.size,
  };
};
