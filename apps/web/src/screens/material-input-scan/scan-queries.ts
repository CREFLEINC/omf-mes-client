import type { ApiClient } from '@omf-mes/api-client';
import { useMutation, type UseMutationResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import {
  hasMaterial,
  isWipLot,
  lifecycleBlockOf,
  toScannedMaterial,
  toScannedMold,
  type ScanDraft,
  isInputAllowedStatus,
  type InputPath,
  type ScanOutcome,
} from './scan';

/**
 * 스캔 한 번의 조회.
 *
 * **조회가 아니라 액션이다** — 작업자가 읽힌 순간에만 일어나고, 같은 코드를 다시 읽으면 다시
 * 나가야 한다. 그래서 `useQuery`가 아니라 `useMutation`이다. 캐시에 앉히면 두 번째 스캔이
 * 조용히 지난 결과를 되돌려 준다.
 *
 * 경로 리터럴은 이 파일에만 둔다 — `openapi-fetch`가 경로를 리터럴 타입으로 요구한다.
 */

type Client = ApiClient['client'];
type LotItem = Parameters<typeof toScannedMaterial>[0];

/**
 * 찾은 LOT을 결과로 옮긴다. 이미 담긴 것이면 중복으로, 투입할 수 없는 상태면 그 사유로 말한다.
 *
 * ⭐ **중복을 먼저 본다.** 이미 담긴 줄을 다시 읽은 것이라면 작업자가 할 일은 「상태를 고쳐
 * 오라」가 아니라 「그 줄은 이미 있다」이다.
 */
const toLotOutcome = (
  draft: ScanDraft,
  code: string,
  lot: LotItem,
  options: ScanLookupOptions,
): ScanOutcome => {
  if (hasMaterial(draft, lot.lotId)) return { kind: 'duplicate', code, lotNo: lot.lotNo };

  /*
   * 「자재 투입 스캔」 끔 공정(반제품 대조 대상)은 앞 공정 반제품만 받는다(피처 018 FR-015). 자재 LOT 은 상태보다 먼저
   * 말한다 — 할 일이 「상태를 고쳐 오라」가 아니라 「이 공정에선 넣지 않는다」다.
   */
  if (options.materialScanOff === true && !isWipLot(lot)) {
    return { kind: 'material-scan-off', code, lotNo: lot.lotNo, itemId: lot.itemId };
  }

  /* 대기 · 폐기 LOT 은 상태보다 생애를 먼저 말한다 — 할 일이 「입하」다(005 US1-6). */
  const lifecycle = lifecycleBlockOf(lot);
  if (lifecycle !== null) return { kind: 'blocked-lifecycle', code, lotNo: lot.lotNo, lifecycle };

  const material = toScannedMaterial(lot);
  if (!isInputAllowedStatus(material.statusCode)) {
    return { kind: 'blocked-status', code, lotNo: material.lotNo, statusCode: material.statusCode };
  }

  return {
    kind: 'material',
    code,
    material:
      options.inputPath === undefined ? material : { ...material, inputPath: options.inputPath },
  };
};

/**
 * 담을 자재 LOT 이 이 작업지시로 출고된 것인지 본다(omf-all-around#480). 반제품은 출고로 받지 않으므로 보지 않는다.
 */
const checkIssued = async (
  outcome: ScanOutcome,
  options: ScanLookupOptions,
): Promise<ScanOutcome> => {
  if (
    outcome.kind !== 'material' ||
    (outcome.material.wip ?? null) !== null ||
    options.isIssuedLot === undefined
  ) {
    return outcome;
  }
  const issued = await options.isIssuedLot(outcome.material.lotId);

  return issued === false
    ? { kind: 'not-issued', code: outcome.code, lotNo: outcome.material.lotNo }
    : outcome;
};

/**
 * 스캔값 하나로 무엇을 읽었는지 정한다 — **세 단계이고 순서가 뜻을 정한다**(omf-mes#254 회신).
 *
 * | 순서 | 질의 | 결과 |
 * | :-: | --- | --- |
 * | 1 | `/trace/lots?lotNo=` | **0건 또는 1건.** LOT 번호 정확 일치이고 공장 안에서 유일하다 |
 * | 2 | `/trace/lots?q=` | 외부 식별자를 훑는다. **여러 건이 올 수 있다** |
 * | 3 | `/mdm/molds?q=` | 금형·지그 |
 *
 * ⭐ **1단계를 앞에 세우는 것이 이 화면의 가장 조용한 위험을 닫는다.** 부분 검색만으로 집으면
 * 여러 건 중 하나를 화면이 임의로 고르게 되고, 다른 범위의 LOT을 잘못 가리켜도 아무 오류가
 * 나지 않는다. 투입 기록은 정정이 아니라 새 기록으로만 고칠 수 있어(이력 불변 B-3) 그 잘못이
 * 그대로 계보에 남는다. 같은 사고가 이미 한 번 있었다(설계 회신 인용 — `omf-mes#176`).
 *
 * ⛔ **스캔값을 건드리지 않는다.** 대소문자 규칙이 계약에 아직 없다(#254 물음 ② — 미결).
 * 화면이 올리거나 내리면 **화면이 서버 규칙을 정한 것**이 되고, 서버가 나중에 반대로 정하면
 * 조용히 어긋난다. 앞뒤 공백만 털어 그대로 보낸다.
 *
 * ⛔ **금형을 `toolTypeCode`로 좁히지 않는다.** 값 목록이 아직 정해지지 않았고(#254 덧붙임),
 * 계약의 `example`은 값 목록이 아니다. 지어낸 값으로 좁히면 지그를 쓰는 공정에서 스캔이
 * **오류 없이 조용히** 실패한다.
 */
const lookupScan = async (
  client: Client,
  draft: ScanDraft,
  code: string,
  options: ScanLookupOptions,
): Promise<ScanOutcome> => {
  /* 1 — 정확 일치. 걸리면 그것이 그 LOT이므로 더 묻지 않는다. */
  const exact = await runRequest(() =>
    client.GET('/trace/lots', { params: { query: { lotNo: code } } }),
  );

  const exactLot = exact.items[0];
  if (exactLot !== undefined)
    return checkIssued(toLotOutcome(draft, code, exactLot, options), options);

  /* 2 — 외부 식별자. 여기서만 여러 건이 나올 수 있다. */
  const lots = await runRequest(() =>
    client.GET('/trace/lots', { params: { query: { q: code } } }),
  );

  if (lots.items.length > 1) return { kind: 'ambiguous', count: lots.items.length };

  const lot = lots.items[0];
  if (lot !== undefined) return checkIssued(toLotOutcome(draft, code, lot, options), options);

  /* 3 — 금형. */
  const molds = await runRequest(() =>
    client.GET('/mdm/molds', { params: { query: { q: code } } }),
  );

  if (molds.items.length > 1) return { kind: 'ambiguous', count: molds.items.length };

  const mold = molds.items[0];

  return mold === undefined
    ? { kind: 'not-found', code }
    : { kind: 'mold', code, mold: toScannedMold(mold) };
};

/** 스캔 한 번의 조건(피처 018). */
export interface ScanLookupOptions {
  /** 「자재 투입 스캔」 끔 공정 ∧ 반제품 대조 대상 — 자재 LOT 을 담지 않는다(FR-015). */
  materialScanOff?: boolean;
  /** 「반제품 목록에서 고르기」로 고른 LOT 이면 `LIST`(FR-009c). 고른 줄도 스캔과 같은 조회를 지난다. */
  inputPath?: InputPath;
  /**
   * 이 자재 LOT 이 이 작업지시로 출고됐는가(omf-all-around#480). `false` 일 때만 담지 않는다 — 모르면(`null`)
   * 종전처럼 담고 판정은 서버에 맡긴다.
   */
  isIssuedLot?: (lotId: number) => Promise<boolean | null>;
}

export interface ScanLookupVariables extends ScanLookupOptions {
  draft: ScanDraft;
  code: string;
}

export type ScanLookupResult = UseMutationResult<ScanOutcome, Error, ScanLookupVariables>;

/**
 * 스캔 조회 훅.
 *
 * **후보 목록을 인자로 받는다.** 중복 판정에 필요한데, 훅이 그것을 들고 있으면 화면의 상태와
 * 훅의 상태가 둘로 갈려 어느 쪽이 정본인지 알 수 없게 된다.
 */
export const useScanLookup = (): ScanLookupResult => {
  const { client } = useApiClient();

  return useMutation({
    mutationFn: ({ draft, code, ...options }: ScanLookupVariables) =>
      lookupScan(client, draft, code, options),
  });
};
