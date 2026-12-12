import type {
  Candidate,
  NotificationEvent,
  Setting,
  SettingDraft,
  SettingRecipient,
  SettingReplace,
} from './types';

export const isApproverEvent = (event: NotificationEvent | undefined): boolean =>
  event?.recipientMode === 'APPROVER';

export const toDraft = (setting: Setting): SettingDraft => ({
  enabled: setting.enabled,
  zaloEnabled: setting.zaloEnabled,
  recipients: setting.recipients,
});

export const addRecipients = (draft: SettingDraft, picked: readonly Candidate[]): SettingDraft => {
  const present = new Set(draft.recipients.map((recipient) => recipient.appUserId));
  const added: SettingRecipient[] = [];

  for (const candidate of picked) {
    if (present.has(candidate.appUserId)) continue;
    present.add(candidate.appUserId);
    added.push({ ...candidate, active: true });
  }

  return { ...draft, recipients: [...draft.recipients, ...added] };
};

export const removeRecipient = (draft: SettingDraft, appUserId: number): SettingDraft => ({
  ...draft,
  recipients: draft.recipients.filter((recipient) => recipient.appUserId !== appUserId),
});

export const noPhoneCount = (draft: SettingDraft): number =>
  draft.recipients.filter((recipient) => !recipient.hasPhone).length;

export const lacksRecipients = (draft: SettingDraft, approver: boolean): boolean =>
  draft.enabled && !approver && draft.recipients.length === 0;

export const hasInactiveRecipient = (draft: SettingDraft): boolean =>
  draft.recipients.some((recipient) => !recipient.active);

export const toReplaceBody = (draft: SettingDraft, approver: boolean): SettingReplace => ({
  enabled: draft.enabled,
  zaloEnabled: draft.zaloEnabled,
  recipientUserIds: approver ? [] : draft.recipients.map((recipient) => recipient.appUserId),
});

export const sameDraft = (left: SettingDraft, right: SettingDraft): boolean => {
  if (left.enabled !== right.enabled || left.zaloEnabled !== right.zaloEnabled) return false;
  if (left.recipients.length !== right.recipients.length) return false;

  const ids = new Set(right.recipients.map((recipient) => recipient.appUserId));
  return left.recipients.every((recipient) => ids.has(recipient.appUserId));
};
