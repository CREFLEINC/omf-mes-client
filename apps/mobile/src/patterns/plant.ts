import { readLocal, removeLocal, writeLocal } from './local-store';

const PLANT_KEY = 'plant-id';

let cached: number | null = null;

export const currentPlantId = (): number | null => cached;

export const readPlantId = async (): Promise<number | null> => {
  const stored = await readLocal(PLANT_KEY);
  const parsed = stored === null ? Number.NaN : Number(stored);

  cached = Number.isSafeInteger(parsed) && parsed >= 1 ? parsed : null;

  return cached;
};

export const rememberPlant = async (plantId: number): Promise<void> => {
  await writeLocal(PLANT_KEY, String(plantId));
  cached = plantId;
};

export const forgetPlant = async (): Promise<void> => {
  await removeLocal(PLANT_KEY);
  cached = null;
};
