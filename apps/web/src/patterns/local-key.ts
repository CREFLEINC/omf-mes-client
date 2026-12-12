import { createIdempotencyKey } from '@omf-mes/api-client';

export const createLocalKey = (): string => createIdempotencyKey();
