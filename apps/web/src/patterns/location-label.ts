export interface LocationLabelSource {
  locationCode: string;
  locationName?: string | null;
  aliasName?: string | null;
}

const trimmed = (text: string | null | undefined): string => text?.trim() ?? '';

export const locationMarkerLabel = (location: LocationLabelSource): string =>
  trimmed(location.aliasName) || trimmed(location.locationName) || location.locationCode;

export const locationOptionLabel = (location: LocationLabelSource): string => {
  const code = location.locationCode;
  const alias = trimmed(location.aliasName);
  if (alias !== '') return `${code} · ${alias}`; // ui-check-ignore: C-13 승인 계약 §1 표기(#267)
  const name = trimmed(location.locationName);
  return name === '' || name === code ? code : `${code} · ${name}`; // ui-check-ignore: C-13 승인 계약 §1 표기(#267)
};
