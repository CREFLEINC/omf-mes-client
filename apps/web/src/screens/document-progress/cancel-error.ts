import type { ApiError } from '@omf-mes/api-client';

export const SUCCESSOR_EXISTS_CODE = 'SUCCESSOR_EXISTS';

const errorItemCodesOf = (error: ApiError): readonly string[] => {
  if (error.kind !== 'validation' && error.kind !== 'stateLocked') return [];

  return error.errors.map((item) => item.code);
};

export const isSuccessorBlocked = (error: ApiError): boolean =>
  errorItemCodesOf(error).includes(SUCCESSOR_EXISTS_CODE);
