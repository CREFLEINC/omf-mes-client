export interface LocationLabelSource {
  locationCode: string;
  locationName?: string | null;
  aliasName?: string | null;
}

const trimmed = (text: string | null | undefined): string => text?.trim() ?? '';

export const locationShownName = (location: LocationLabelSource): string => {
  const name = trimmed(location.locationName);

  return trimmed(location.aliasName) || (name === location.locationCode ? '' : name);
};

export const locationNameOrCode = (location: LocationLabelSource): string =>
  locationShownName(location) || location.locationCode;

export const locationNameWithCode = (location: LocationLabelSource): string => {
  const shown = locationShownName(location);

  return shown === '' ? location.locationCode : `${shown} (${location.locationCode})`;
};
