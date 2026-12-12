import type { components } from '@omf-mes/api-client';

type HandoverAlertSetting = components['schemas']['HandoverAlertSetting'];
type HandoverAlertSettingReplace = components['schemas']['HandoverAlertSettingReplace'];
type HandoverAlertSettingSummary = components['schemas']['HandoverAlertSettingSummary'];
type HandoverAlertSettingSummaryItem =
  components['schemas']['HandoverAlertSettingSummary']['items'][number];
type HandoverAlertType = components['schemas']['HandoverAlertType'];

export type { HandoverAlertType, HandoverAlertSetting, HandoverAlertSettingReplace };
export type SettingSummary = HandoverAlertSettingSummary;
export type SettingSummaryItem = HandoverAlertSettingSummaryItem;
export type Plant = components['schemas']['Plant'];
export type CandidatePage = components['schemas']['RecipientCandidatePage'];
export type Candidate = CandidatePage['items'][number];

export const MAX_RECIPIENTS = 5;

export interface DraftRecipient {
  userId: number;
  name: string;
  loginId: string;
  departmentName: string | null;
  hasPhone: boolean;
  active: boolean;
}

export interface SettingDraft {
  enabled: boolean;
  zaloEnabled: boolean;
  recipients: DraftRecipient[];
}

export interface Option {
  value: string;
  label: string;
}
