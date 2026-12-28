const textOf = (value: number): string => String(Number(value.toFixed(6)));

export const toleranceText = (target: number, lower: number, upper: number): string => {
  const above = Number((upper - target).toFixed(6));
  const below = Number((target - lower).toFixed(6));
  if (above === below) return `${textOf(target)} ±${textOf(above)}`;
  const upperText = above < 0 ? textOf(above) : `+${textOf(above)}`;
  const lowerText = below < 0 ? `+${textOf(-below)}` : `-${textOf(below)}`;

  return `${textOf(target)} ${upperText}/${lowerText}`;
};
