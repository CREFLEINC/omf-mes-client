import { createIdempotencyKey } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { runRequest, toApiError } from '../../patterns/request';
import type { BulkStep } from './bulk-create-plan';
import {
  locationDetailPath,
  invalidateOtherScreensAfterLocationWrite,
  locationKeys,
} from './queries';
import type { Location } from './types';

export interface BulkFailure {
  code: string;
  reason: string;
}

export type BulkRunState =
  | { status: 'idle' }
  | { status: 'running'; done: number; total: number }
  | { status: 'done' }
  | { status: 'partial'; failures: BulkFailure[]; failedRacks: number; created: number };

export const bulkFailureReason = (error: unknown): string => {
  const apiError = toApiError(error);
  switch (apiError.kind) {
    case 'validation':
    case 'stateLocked':
      return apiError.errors[0]?.message ?? messages.httpError.title;
    case 'conflict':
      return apiError.message === '' ? messages.httpError.title : apiError.message;
    case 'http':
      return apiError.message ?? messages.httpError.title;
    case 'network':
      return messages.warehouseLocation.bulkCreate.netFail;
  }
};

const locationsOf = (step: BulkStep): number =>
  step.kind === 'zone' ? 1 : 1 + step.levelCount + step.levelCount * step.cellCountPerLevel;

export const useBulkCreate = (warehouseId: number) => {
  const { client, etags } = useApiClient();
  const queryClient = useQueryClient();
  const [state, setState] = useState<BulkRunState>({ status: 'idle' });
  const memory = useRef<{
    steps: readonly BulkStep[];
    done: Set<number>;
    zoneIds: Map<number, number>;
    renames: Map<number, Location>;
  } | null>(null);

  const renameToCode = useCallback(
    async (created: Location): Promise<void> => {
      const detail = await runRequest(() =>
        client.GET('/mdm/locations/{locationId}', {
          params: { path: { locationId: created.locationId } },
        }),
      );
      await runRequest(() =>
        client.PUT('/mdm/locations/{locationId}', {
          params: {
            path: { locationId: created.locationId },
            header: {
              'Idempotency-Key': createIdempotencyKey(),
              'If-Match': etags.ifMatch(locationDetailPath(created.locationId)) ?? '',
            },
          },
          body: {
            locationName: created.locationCode,
            aliasName: detail.location.aliasName ?? null,
          },
        }),
      );
    },
    [client, etags],
  );

  const postLocation = useCallback(
    (parentLocationId: number | null, code: string): Promise<Location> =>
      runRequest(() =>
        client.POST('/mdm/locations', {
          params: { header: { 'Idempotency-Key': createIdempotencyKey() } },
          body: { warehouseId, parentLocationId, locationName: code, aliasName: null },
        }),
      ),
    [client, warehouseId],
  );

  const run = useCallback(
    async (steps: readonly BulkStep[]): Promise<void> => {
      if (memory.current?.steps !== steps) {
        memory.current = { steps, done: new Set(), zoneIds: new Map(), renames: new Map() };
      }
      const { done, zoneIds, renames } = memory.current;
      const pending = steps
        .map((step, index) => ({ step, index }))
        .filter((e) => !done.has(e.index));
      const retryRenames = [...renames.values()];
      if (pending.length === 0 && retryRenames.length === 0) return;

      const failures: BulkFailure[] = [];
      const failedZones = new Map<number, string>();
      let failedRacks = 0;
      let count = 0;
      const total = pending.length + retryRenames.length;
      setState({ status: 'running', done: 0, total });

      const alignName = async (index: number, created: Location): Promise<void> => {
        if (created.locationName === created.locationCode) return;
        try {
          await renameToCode(created);
          renames.delete(index);
        } catch (error) {
          renames.set(index, created);
          failures.push({
            code: created.locationCode,
            reason: messages.warehouseLocation.bulkCreate.renameFailed(bulkFailureReason(error)),
          });
        }
      };

      for (const [index, created] of [...renames.entries()]) {
        await alignName(index, created);
        count += 1;
        setState({ status: 'running', done: count, total });
      }

      for (const { step, index } of pending) {
        try {
          if (step.kind === 'zone') {
            const zone = await postLocation(null, step.code);
            done.add(index);
            zoneIds.set(step.index, zone.locationId);
            await alignName(index, zone);
          } else {
            const skipped =
              step.zoneRef.kind === 'new' ? failedZones.get(step.zoneRef.index) : undefined;
            if (skipped !== undefined) {
              failedRacks += 1;
              continue;
            }
            const zoneId =
              step.zoneRef.kind === 'new'
                ? zoneIds.get(step.zoneRef.index)
                : step.zoneRef.locationId;
            if (zoneId === undefined) throw new Error('zone');
            if (step.levelCount === 0) {
              const rack = await postLocation(zoneId, step.code);
              done.add(index);
              await alignName(index, rack);
            } else {
              await runRequest(() =>
                client.POST('/mdm/locations:rack', {
                  params: { header: { 'Idempotency-Key': createIdempotencyKey() } },
                  body: {
                    parentLocationId: zoneId,
                    levelCount: step.levelCount,
                    cellCountPerLevel: step.cellCountPerLevel,
                  },
                }),
              );
            }
          }
          done.add(index);
        } catch (error) {
          const reason = bulkFailureReason(error);
          failures.push({ code: step.code, reason });
          if (step.kind === 'zone') failedZones.set(step.index, reason);
          else failedRacks += 1;
        } finally {
          count += 1;
          setState({ status: 'running', done: count, total });
        }
      }

      await queryClient.invalidateQueries({ queryKey: locationKeys.all });
      invalidateOtherScreensAfterLocationWrite(queryClient);
      if (failures.length === 0) {
        setState({ status: 'done' });
        return;
      }
      const created = steps.reduce(
        (sum, step, index) => (done.has(index) ? sum + locationsOf(step) : sum),
        0,
      );
      setState({ status: 'partial', failures, failedRacks, created });
    },
    [client, postLocation, queryClient, renameToCode],
  );

  return { state, run };
};
