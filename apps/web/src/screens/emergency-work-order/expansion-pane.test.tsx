import { messages } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { ExpansionState } from './expansion';
import { ExpansionPane, type ExpansionPaneProps } from './expansion-pane';
import type { Bom, Routing, RoutingOperation } from './types';

const t = messages.emergencyWorkOrder.expansion;

const bom = (overrides: Partial<Bom> = {}): Bom => ({
  bomId: 71,
  parentItemId: 5001,
  bomCode: 'SYN-BOM-0001',
  bomVersion: 3,
  statusCode: 'SYN_ACTIVE',
  isDefault: true,
  effectiveFrom: '2026-01-01',
  baseQty: 1,
  baseUomId: 11,
  ...overrides,
});

const routing = (overrides: Partial<Routing> = {}): Routing => ({
  routingId: 31,
  itemId: 5001,
  routingCode: 'SYN-RT-0001',
  routingVersion: 2,
  statusCode: 'SYN_ACTIVE',
  isDefault: true,
  ...overrides,
});

const operation = (overrides: Partial<RoutingOperation> = {}): RoutingOperation => ({
  routingOperationId: 901,
  routingId: 31,
  operationSeq: 10,
  processId: 41,
  operationName: '사출',
  mesManaged: true,
  materialInputManaged: true,
  productionResultManaged: true,
  inspectionManaged: false,
  isOutsourced: false,
  outputLotRequired: true,
  equipmentRequired: false,
  moldRequired: false,
  ...overrides,
});

const READY: ExpansionState = {
  kind: 'ready',
  bom: bom(),
  routing: routing(),
  operations: [
    operation(),
    operation({ routingOperationId: 902, operationSeq: 20, operationName: '조립' }),
  ],
};

const renderPane = (overrides: Partial<ExpansionPaneProps> = {}) => {
  const onSelectRouting = vi.fn();

  render(
    <ExpansionPane
      state={READY}
      orderQtyText="200"
      uomLabel="EA"
      selectedRoutingId={31}
      onSelectRouting={onSelectRouting}
      {...overrides}
    />,
  );

  return { onSelectRouting, region: screen.getByRole('region', { name: t.title }) };
};

describe('ExpansionPane', () => {
  describe('개정 고르기', () => {
    const NEEDS: ExpansionState = {
      kind: 'needsRevision',
      routings: [
        routing(),
        routing({ routingId: 32, routingVersion: 3, statusCode: 'SYN_OBSOLETE' }),
      ],
    };

    it('고를 개정을 전부 내준다', async () => {
      const { onSelectRouting, region } = renderPane({ state: NEEDS, selectedRoutingId: null });
      const user = userEvent.setup();

      await user.click(within(region).getByLabelText(t.revisionLabel));
      await user.click(screen.getByRole('option', { name: /SYN-RT-0001 개정 3/ }));

      expect(onSelectRouting).toHaveBeenCalledWith(32);
    });
  });
});
