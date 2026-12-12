import { defectCodeAdapter, type CodeAdapter } from './adapters';
import type { CodeKind } from './types';

export interface CodeTabDefinition {
  kind: CodeKind;
  adapter: CodeAdapter;
}

const toTab = (adapter: CodeAdapter): CodeTabDefinition => ({ kind: adapter.kind, adapter });

export const CODE_TABS: readonly [CodeTabDefinition, ...CodeTabDefinition[]] = [
  toTab(defectCodeAdapter),
];

export const resolveTab = (param: string | null): CodeTabDefinition =>
  CODE_TABS.find((tab) => tab.kind === param) ?? CODE_TABS[0];
