export interface DeviceModel {
  model: string | null;
  platform: string | null;
}

const MODEL = /Android [\d.]+;\s*([^;)]+?)(?:\s+Build\/[^;)]*)?\s*[;)]/;
const PLATFORM = /(Android [\d.]+)/;

export const readDeviceModel = (userAgent: string): DeviceModel => ({
  model: MODEL.exec(userAgent)?.[1]?.trim() ?? null,
  platform: PLATFORM.exec(userAgent)?.[1] ?? null,
});
