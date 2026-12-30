import type { components } from '@omf-mes/api-client';
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useRef } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { createIdempotencyKey } from '../../patterns/outbox';
import { runRequest, toApiError, type ApiCallResult } from '../../patterns/request';

export type PickUnit = components['schemas']['PickUnit'];
export type PickUnitRegister = components['schemas']['PickUnitRegister'];
export type PickUnitKind = PickUnitRegister['unitCode'];

export interface VersionedPickUnit {
  unit: PickUnit;
  version: string;
}

export const PACKAGE_UOM_CODES: readonly string[] = ['BAG', 'BOX', 'ROL', 'ROLL'];

export const registeredQtyOf = (unit: PickUnit, kind: PickUnitKind): number | null =>
  kind === 'CART' ? unit.itemCartLoadQty : (unit.lotPackageQty ?? unit.itemPackageQty);

export const labelCountOf = (qty: number, size: number): number =>
  Math.ceil(Number((qty / size).toFixed(6)));

const pickUnitKey = (lotNo: string | null) => ['pick-unit', lotNo] as const;

const readVersioned = async (
  call: () => Promise<ApiCallResult<PickUnit>>,
): Promise<VersionedPickUnit> => {
  let version: string | null = null;
  const unit = await runRequest(async () => {
    const result = await call();
    version = result.response.headers.get('ETag');
    return result;
  });

  if (version === null) throw new Error('품목 버전을 받지 못했습니다.');

  return { unit, version };
};

export const usePickUnit = (
  lotNo: string | null,
  enabled: boolean,
): UseQueryResult<VersionedPickUnit> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: pickUnitKey(lotNo),
    enabled: enabled && lotNo !== null,
    staleTime: 0,
    retry: false,
    queryFn: ({ signal }) => {
      if (lotNo === null) throw new Error('LOT을 스캔하기 전에는 포장 단위를 조회하지 않습니다.');

      return readVersioned(() =>
        client.GET('/logistics/pick-units', { params: { query: { lotNo } }, signal }),
      );
    },
  });
};

export interface RegisterInput {
  body: PickUnitRegister;
  version: string;
  workerNo: string;
}

export const useRegisterPickUnit = () => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const attempt = useRef<{ input: string; key: string } | null>(null);

  return useMutation({
    mutationFn: ({ body, version, workerNo }: RegisterInput) => {
      const input = JSON.stringify([body, version, workerNo]);
      const key = attempt.current?.input === input ? attempt.current.key : createIdempotencyKey();
      attempt.current = { input, key };

      return readVersioned(() =>
        client.POST('/logistics/pick-units:register', {
          params: {
            header: { 'Idempotency-Key': key, 'If-Match': version, 'X-Worker-No': workerNo },
          },
          body,
        }),
      );
    },
    onSuccess: (saved) => {
      attempt.current = null;
      queryClient.setQueryData<VersionedPickUnit>(pickUnitKey(saved.unit.lotNo), saved);
    },
    onError: (cause) => {
      if (toApiError(cause).kind !== 'network') attempt.current = null;
    },
  });
};
