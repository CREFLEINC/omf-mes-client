import type {
  Candidate,
  DraftRecipient,
  HandoverAlertSetting,
  HandoverAlertSettingReplace,
  SettingDraft,
} from './types';

export const toDraft = (setting: HandoverAlertSetting): SettingDraft => ({
  enabled: setting.enabled,
  zaloEnabled: setting.zaloEnabled,
  recipients: setting.recipients.map((recipient) => ({
    userId: recipient.userId,
    name: recipient.name,
    loginId: recipient.loginId,
    departmentName: recipient.departmentName ?? null,
    hasPhone: recipient.hasPhone,
    active: recipient.active,
  })),
});

export const setEnabled = (draft: SettingDraft, enabled: boolean): SettingDraft => ({
  ...draft,
  enabled,
  zaloEnabled: enabled ? draft.zaloEnabled : false,
});

export const addRecipients = (draft: SettingDraft, picked: readonly Candidate[]): SettingDraft => {
  const present = new Set(draft.recipients.map((recipient) => recipient.userId));
  const added: DraftRecipient[] = [];

  for (const candidate of picked) {
    if (present.has(candidate.appUserId)) continue;
    present.add(candidate.appUserId);
    added.push({
      userId: candidate.appUserId,
      name: candidate.userName,
      loginId: candidate.loginId,
      departmentName: candidate.departmentName ?? null,
      hasPhone: candidate.hasPhone,
      active: true,
    });
  }

  return { ...draft, recipients: [...draft.recipients, ...added] };
};

export const removeRecipient = (draft: SettingDraft, userId: number): SettingDraft => ({
  ...draft,
  recipients: draft.recipients.filter((recipient) => recipient.userId !== userId),
});

export const noPhoneCount = (draft: SettingDraft): number =>
  draft.recipients.filter((recipient) => !recipient.hasPhone).length;

export const inactiveCount = (draft: SettingDraft): number =>
  draft.recipients.filter((recipient) => !recipient.active).length;

export const lacksRecipients = (draft: SettingDraft): boolean =>
  draft.enabled && draft.recipients.length === 0;

export const toReplaceBody = (draft: SettingDraft): HandoverAlertSettingReplace => ({
  enabled: draft.enabled,
  zaloEnabled: draft.enabled && draft.zaloEnabled,
  recipientUserIds: draft.recipients.map((recipient) => recipient.userId),
});

export const sameDraft = (left: SettingDraft, right: SettingDraft): boolean => {
  if (left.enabled !== right.enabled || left.zaloEnabled !== right.zaloEnabled) return false;
  if (left.recipients.length !== right.recipients.length) return false;

  const ids = new Set(right.recipients.map((recipient) => recipient.userId));
  return left.recipients.every((recipient) => ids.has(recipient.userId));
};
