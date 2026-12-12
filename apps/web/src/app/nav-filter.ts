import { navSidebarLabel, type NavEntry, type NavGroup } from './nav-tree';
import { localizedLabel } from '../patterns/localized-label';
import type { WebAccess } from '../patterns/web-access';

const normalize = (value: string): string => value.toLowerCase().replace(/[\s·・]/g, '');

const matches = (entry: NavEntry, needle: string): boolean =>
  [localizedLabel(entry), navSidebarLabel(entry)].some((name) => normalize(name).includes(needle));

const searchNavEntry = (entry: NavEntry, needle: string): readonly NavEntry[] => {
  const tabs = [...(entry.tabs ?? []), ...(entry.screenTabLinks ?? [])];
  const hubMatches = matches(entry, needle);

  if (tabs.length === 0) return hubMatches ? [entry] : [];

  const matchedTabs = tabs.filter((tab) => matches({ ...tab, icon: entry.icon }, needle));
  const shown = matchedTabs.length > 0 ? matchedTabs : hubMatches ? tabs : [];

  return shown.map((tab) => ({
    to: tab.to,
    icon: entry.icon,
    label: tab.label,
    labelVi: tab.labelVi,
  }));
};

export const filterNavGroups = (
  groups: readonly NavGroup[],
  query: string,
): readonly NavGroup[] => {
  const needle = normalize(query);

  if (needle === '') return groups;

  return (
    groups
      .map((group) => ({
        ...group,
        items: group.items.flatMap((item) => searchNavEntry(item, needle)),
      }))
      .filter((group) => group.items.length > 0)
  );
};

export const matchesNavEntry = (entry: NavEntry, query: string): boolean => {
  const needle = normalize(query);

  return needle === '' || matches(entry, needle);
};

export const hasNoNavMatch = (entries: readonly NavEntry[], query: string): boolean => {
  const needle = normalize(query);

  return needle !== '' && !entries.some((entry) => searchNavEntry(entry, needle).length > 0);
};

export const filterNavGroupsByAccess = (
  groups: readonly NavGroup[],
  access: WebAccess,
): readonly NavGroup[] => {
  if (access.state === 'unknown') return groups;

  return (
    groups
      .map((group) => ({
        ...group,
        items: group.items.flatMap((item) => {
          const allowed = narrowNavEntryByAccess(item, access);

          return allowed === null ? [] : [allowed];
        }),
      }))
      .filter((group) => group.items.length > 0)
  );
};

const allowsEntry = (entry: NavEntry, access: WebAccess): boolean =>
  access.allows(entry.to) || (entry.alsoFor ?? []).some((path) => access.allows(path));

const narrowNavEntryByAccess = (entry: NavEntry, access: WebAccess): NavEntry | null => {
  if (entry.tabs === undefined) return allowsEntry(entry, access) ? entry : null;

  const tabs = entry.tabs.filter(
    (tab) => access.allows(tab.to) || (tab.alsoFor ?? []).some((path) => access.allows(path)),
  );
  const [first] = tabs;

  return first === undefined ? null : { ...entry, to: first.to, tabs };
};

export const isNavEntryAllowed = (entry: NavEntry, access: WebAccess): boolean =>
  allowsEntry(entry, access);
