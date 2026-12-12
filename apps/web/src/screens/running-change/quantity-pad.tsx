export const stripLeadingZeros = (value: string): string => value.replace(/^0+(?=\d)/u, '');
