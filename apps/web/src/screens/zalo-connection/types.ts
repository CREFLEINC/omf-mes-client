import type { components } from '@omf-mes/api-client';

type ZaloConnectionForward = components['schemas']['ZaloConnection'];
type ZaloConnectionReplaceForward = components['schemas']['ZaloConnectionReplace'];

export type Connection = ZaloConnectionForward;
export type ConnectionReplace = ZaloConnectionReplaceForward;

export interface ConnectionFormValues {
  appId: string;
  secretKey: string | null;
  refreshToken: string | null;
  paramMaxLength: string;
  templates: Record<string, string>;
}

export type SaveSection =
  { kind: 'connection' } | { kind: 'event'; code: string } | { kind: 'handover'; code: string };
