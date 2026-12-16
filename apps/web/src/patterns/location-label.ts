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
  const name = trimmed(location.locationName);
  const shown = trimmed(location.aliasName) || (name === code ? '' : name);
  return shown === '' ? code : `${shown} (${code})`;
};
