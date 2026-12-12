import { PLANT_UTC_OFFSET, plantToday } from '../../patterns/plant-time';
export const plantTodayRange = (now: Date = new Date()) => {
  const from = `${plantToday(now)}T00:00:00${PLANT_UTC_OFFSET}`;
  return {
    requestedAtFrom: from,
    requestedAtTo: new Date(new Date(from).getTime() + 86_400_000).toISOString(),
  };
};
