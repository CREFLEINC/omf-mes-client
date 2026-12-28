import { ko, vi } from '@omf-mes/i18n/locales';
import { describe, expect, it } from 'vitest';

import { NAV_GROUPS } from './nav-tree';

const menuPathOf = (to: string, locale: 'ko' | 'vi'): string | null => {
  const name = (named: { label: string; labelVi: string }) =>
    locale === 'vi' ? named.labelVi : named.label;

  for (const group of NAV_GROUPS) {
    for (const entry of group.items) {
      const tab = entry.tabs?.find((candidate) => candidate.to === to);
      if (tab !== undefined)
        return (
          name(tab) === name(entry)
            ? [name(group), name(entry)]
            : [name(group), name(entry), name(tab)]
        ).join(' › ');
      if (entry.tabs === undefined && entry.to === to)
        return [name(group), name(entry)].join(' › ');
    }
  }

  return null;
};

describe('안내용 메뉴 경로', () => {
  it.each([
    ['/production/work-order-close', 'workOrderClose'],
    ['/production/production-orders', 'productionOrder'],
    ['/master-data/integration-sync', 'integrationSync'],
    ['/system/terminal-process-map', 'terminalProcessMap'],
  ] as const)('%s 의 menuPath 가 메뉴 라벨과 같다', (to, key) => {
    expect(ko[key].menuPath).toBe(menuPathOf(to, 'ko'));
    expect(vi[key].menuPath).toBe(menuPathOf(to, 'vi'));
  });
});
