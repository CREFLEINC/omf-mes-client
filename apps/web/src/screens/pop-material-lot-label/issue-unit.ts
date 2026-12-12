export type IssueUnit = number | null;

export const ISSUE_UNITS: readonly IssueUnit[] = [null, 10, 20, 50];

export const ISSUE_UNIT_STORAGE_KEY = 'omf-mes.pop-material-lot-label.issue-unit';

export const storedIssueUnit = (): IssueUnit => {
  try {
    const raw = globalThis.localStorage.getItem(ISSUE_UNIT_STORAGE_KEY);
    const unit = raw === null ? null : Number(raw);

    return ISSUE_UNITS.includes(unit) ? unit : null;
  } catch {
    return null;
  }
};

export const rememberIssueUnit = (unit: IssueUnit): void => {
  try {
    if (unit === null) globalThis.localStorage.removeItem(ISSUE_UNIT_STORAGE_KEY);
    else globalThis.localStorage.setItem(ISSUE_UNIT_STORAGE_KEY, String(unit));
  } catch {
  }
};
