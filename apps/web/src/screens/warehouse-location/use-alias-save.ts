import { type components, createIdempotencyKey } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { fetchQueryPastCancel } from '../../patterns/fetch-query-past-cancel';
import { runRequest, toApiError } from '../../patterns/request';
import { locationToFormValues, toLocationUpdate } from './mappers';
import {
  locationDetailPath,
  invalidateOtherScreensAfterLocationWrite,
  locationKeys,
} from './queries';
import type { Location } from './types';

type LocationDetailResponse = components['schemas']['LocationDetailResponse'];

export type AliasSaveResult =
  | { kind: 'saved'; location: Location }
  | { kind: 'conflict'; latestAlias: string }
  | { kind: 'failed'; message: string };

const CONFLICT_STATUSES = new Set([409, 412]);

const statusOf = (error: unknown): number | undefined => {
  const apiError = toApiError(error);
  return 'status' in apiError ? apiError.status : undefined;
};

const failureMessage = (error: unknown): string => {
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
      return messages.httpError.offline;
  }
};

export const useAliasSave = () => {
  const { client, etags } = useApiClient();
  const queryClient = useQueryClient();

  const load = useCallback(
    (locationId: number): Promise<LocationDetailResponse> =>
      fetchQueryPastCancel(queryClient, {
        queryKey: locationKeys.detail(locationId),
        staleTime: 0,
        queryFn: () =>
          runRequest(() =>
            client.GET('/mdm/locations/{locationId}', { params: { path: { locationId } } }),
          ),
      }),
    [client, queryClient],
  );

  const save = useCallback(
    async (location: Location, aliasText: string): Promise<AliasSaveResult> => {
      try {
        const stored =
          queryClient.getQueryData<LocationDetailResponse>(locationKeys.detail(location.locationId))
            ?.location ?? (await load(location.locationId)).location;
        const saved = await runRequest(() =>
          client.PUT('/mdm/locations/{locationId}', {
            params: {
              path: { locationId: stored.locationId },
              header: {
                'Idempotency-Key': createIdempotencyKey(),
                'If-Match': etags.ifMatch(locationDetailPath(stored.locationId)) ?? '',
              },
            },
            body: toLocationUpdate(
              { ...locationToFormValues(stored), aliasName: aliasText },
              stored,
            ),
          }),
        );
        return { kind: 'saved', location: saved };
      } catch (error) {
        const status = statusOf(error);
        if (status !== undefined && CONFLICT_STATUSES.has(status)) {
          try {
            const latest = await load(location.locationId);
            return { kind: 'conflict', latestAlias: latest.location.aliasName ?? '' };
          } catch (reloadError) {
            return { kind: 'failed', message: failureMessage(reloadError) };
          }
        }
        return { kind: 'failed', message: failureMessage(error) };
      } finally {
        await queryClient.invalidateQueries({ queryKey: locationKeys.all });
        invalidateOtherScreensAfterLocationWrite(queryClient);
      }
    },
    [client, etags, load, queryClient],
  );

  return { load, save };
};
