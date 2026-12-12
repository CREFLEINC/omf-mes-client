import type { components } from '@omf-mes/api-client';

type Schemas = components['schemas'];

export type NotificationEvent = Schemas['NotificationEvent'];
export type Department = Schemas['Department'];
export type SettingSummary = Schemas['NotificationSettingSummary'];
export type SettingSummaryItem = SettingSummary['items'][number];
export type Setting = Schemas['NotificationSetting'];
export type SettingRecipient = Setting['recipients'][number];
export type SettingReplace = Schemas['NotificationSettingReplace'];
export type CandidatePage = Schemas['RecipientCandidatePage'];
export type Candidate = CandidatePage['items'][number];

export interface SettingDraft {
  enabled: boolean;
  zaloEnabled: boolean;
  recipients: SettingRecipient[];
}

export interface Option {
  value: string;
  label: string;
}
