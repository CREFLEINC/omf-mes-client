import type { ApiClient } from '@omf-mes/api-client';
import { createIdempotencyKey } from '@omf-mes/api-client';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { MAX_AUTO_ATTEMPTS, isRejected, retryDelayOf } from '../../patterns/outbox-policy';
import { splitError, type SplitError } from '../../patterns/master';
import { runRequest, toApiError } from '../../patterns/request';
import { SAVE_FIELDS } from './queries';
import type { ProductionResult, ProductionResultCreate } from './types';

/**
 * 작업실적 outbox — **공유계약 C-1** · 스펙 §5-3.
 *
 * 스펙 §5-3 이 이 화면을 오프라인 대상으로 못박았다. 조항이 정한 다섯을 여기서 지킨다.
 *
 * | # | 규칙 | 여기서 |
 * | :-: | --- | --- |
 * | 1 | `idempotency_key` 는 **클라이언트가 생성**해 outbox 에 담는다 | 담을 때 한 번 만든다 |
 * | 2 | **로컬 저장 후 즉시 성공 피드백** — 통신을 기다리지 않는다 | `enqueue` 가 곧 성공이다 |
 * | 3 | 발생 시각과 서버 수신 시각을 분리 | `occurredAt` 을 담을 때 박는다 |
 * | 4 | **연결 상태와 미동기 건수를 상시 표시** | `pendingCount` 를 머리가 낸다 |
 * | 5 | 재전송은 **같은 키로** | 키가 항목에 붙어 있고 시도마다 바뀌지 않는다 |
 *
 * ⭐ **4번이 2번의 전제다.** 미전송 건수가 없으면 서버에 도달하지 않은 사실을 알 방법이
 * 사라지므로, 그 표시는 선택이 아니라 필수 요건이다.
 *
 * ⛔ **`202` 분기를 만들지 않는다.** 오프라인이면 요청 자체가 나가지 않아 서버가 `202` 를 보낼
 * 수 없다 — 이 경로의 성공 응답은 `201` 하나다(변경 통지 #97).
 *
 * ⛔ **`If-Match` 를 싣지 않는다**(C-9). 새로 만드는 쓰기라 잠글 판본이 없고, 큐에 쌓인 요청은
 * 토큰을 싣지 않는다.
 *
 * ⚠ **사번을 항목에 함께 담는다.** 재전송은 화면이 다시 그려진 뒤에 일어날 수 있는데, 그때
 * 진입값이 비어 있으면 헤더를 채울 수 없어 **서버가 거부한다.** 담을 때의 사번이 그 실적을
 * 「누가 한 일」로 만드는 값이므로 나중 값으로 대신할 수도 없다(귀속 조항 D-5).
 *
 * ⚠ **키를 저장소에 함께 담는 이유** — 훅이 들고 있는 멱등 키는 메모리에만 살아서 새로고침을
 * 넘기지 못한다. 넘기지 못하면 같은 실적이 **두 건**으로 기록된다.
 */

type Client = ApiClient['client'];

/** 큐에 담긴 한 건. */
export interface OutboxEntry {
  idempotencyKey: string;
  /** 이 쓰기의 귀속 사번. 헤더로만 나가고 본문에는 실리지 않는다. */
  workerNo: string;
  body: ProductionResultCreate;
}

export const STORAGE_KEY = 'omf-mes.production-result.outbox';

/**
 * 저장소에서 읽은 값이 **보낼 수 있는 모양인가.**
 *
 * ⛔ **믿고 넘기지 않는다.** 지난 판의 화면이 썼거나 손으로 고쳐졌을 수 있고, 그 끝에 있는
 * 것은 **되돌릴 수 없는 실적 기록**이다. 계약이 필수로 둔 것과 헤더가 요구하는 것만 확인한다.
 */
export const isSendableEntry = (value: unknown): value is OutboxEntry => {
  if (typeof value !== 'object' || value === null) return false;

  const entry = value as Record<string, unknown>;
  if (typeof entry.idempotencyKey !== 'string' || entry.idempotencyKey === '') return false;
  if (typeof entry.workerNo !== 'string' || entry.workerNo === '') return false;

  const body = entry.body;
  if (typeof body !== 'object' || body === null) return false;

  const fields = body as Record<string, unknown>;

  return (
    typeof fields.workOrderId === 'number' &&
    typeof fields.goodQty === 'number' &&
    typeof fields.uomId === 'number' &&
    typeof fields.occurredAt === 'string'
  );
};

/**
 * 저장소에서 큐를 읽는다.
 *
 * ⛔ **읽기가 화면을 세우지 못하게 하지 않는다.** 사생활 보호 모드·저장소 차단·손상된 값이
 * 전부 던질 수 있는 자리라, 실패하면 빈 큐로 시작한다.
 *
 * ⚠ **모양이 깨진 항목은 조용히 버린다.** 되살릴 방법이 없고, 남겨 두면 큐 맨 앞에서 매번
 * 거부돼 **그 뒤에 쌓인 정상 건까지 함께 막는다.**
 */
const readStored = (): OutboxEntry[] => {
  try {
    const raw = globalThis.localStorage.getItem(STORAGE_KEY);
    if (raw === null) return [];

    const parsed: unknown = JSON.parse(raw);

    return Array.isArray(parsed) ? parsed.filter(isSendableEntry) : [];
  } catch {
    return [];
  }
};

const writeStored = (entries: readonly OutboxEntry[]): void => {
  try {
    globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch {
    /* ⚠ 저장에 실패해도 큐는 메모리에 남아 이 세션 동안은 나간다. 여기서 던지면 이미 성공을
     * 본 작업자의 화면이 그 자리에서 무너진다. */
  }
};

const postEntry = async (client: Client, entry: OutboxEntry): Promise<ProductionResult> =>
  runRequest(() =>
    client.POST('/production/production-results', {
      params: {
        header: {
          /* ⛔ 시도마다 새로 만들지 않는다 — 재전송이 새 실적이 된다(C-1 #5). */
          'Idempotency-Key': entry.idempotencyKey,
          /* ⛔ 없으면 서버가 거부한다. 인증이 아니라 귀속이다(D-5). */
          'X-Worker-No': entry.workerNo,
        },
      },
      body: entry.body,
    }),
  );

export interface Outbox {
  /** 아직 서버에 닿지 않은 건수. **상시 표시가 필수 요건이다**(C-1 #4). */
  pendingCount: number;
  /** 지금 연결돼 있는가. 건수와 함께 낸다 — 끊긴 것과 밀리는 것은 다르다. */
  isOnline: boolean;
  /** 큐에 담는다. **이것이 곧 성공이다** — 통신을 기다리지 않는다(C-1 #2). */
  /** 담은 항목의 멱등 키를 돌려준다 — 적용 알림에서 그 항목을 알아본다. */
  enqueue: (workerNo: string, body: ProductionResultCreate) => string;
  /** 서버가 거부한 것 — 인라인용·배너용으로 갈라 둔다. 없으면 `null`. */
  rejection: SplitError | null;
  clearRejection: () => void;
  /**
   * 자동 재전송을 멈춘 상태인가. **항목은 큐에 그대로 있다** — 사라진 것이 아니라 멈춘 것이다.
   * 연결이 살아나거나 사용자가 다시 시도하면 풀린다.
   */
  isStalled: boolean;
  /** 멈춘 큐를 사람이 깨운다. */
  retryNow: () => void;
  /** 이 LOT의 실적이 아직 서버 적용을 기다리는가. 통합 출력 흐름의 중복 적재 방지용이다. */
  isPendingForLot: (lotId: number) => boolean;
}

export interface OutboxOptions {
  /** 서버가 같은 멱등 키의 실적을 수락한 뒤 호출한다. 큐 적재만으로 호출하지 않는다. */
  /** 두 번째 인자는 서버 응답 — 작업지시 진척(`workOrderProgress`)이 실려 올 수 있다. */
  onApplied?: (entry: OutboxEntry, result: ProductionResult) => void;
}

/**
 * outbox 훅.
 *
 * ⚠ **한 번에 한 건씩 순서대로 보낸다.** 병렬로 보내면 하나가 실패했을 때 어디까지 갔는지
 * 알 수 없다.
 */
export const useOutbox = (options: OutboxOptions = {}): Outbox => {
  const { client } = useApiClient();

  const [entries, setEntries] = useState<OutboxEntry[]>(readStored);
  const [rejection, setRejection] = useState<SplitError | null>(null);
  const [isOnline, setIsOnline] = useState(() => globalThis.navigator.onLine);
  const onAppliedRef = useRef(options.onApplied);
  onAppliedRef.current = options.onApplied;

  /* 비우는 작업이 겹쳐 돌면 같은 항목이 두 번 나간다 — 키가 같아 서버가 흡수하지만, 굳이. */
  const draining = useRef(false);

  /*
   * ⭐ **다시 시도할 계기를 만드는 자리다.** 통신이 끊겨 실패하면 큐도 연결 상태도 그대로라
   * 비우기 효과가 다시 돌 이유가 없다 — 그러면 큐는 연결이 살아 있는데도 영원히 멈춰 선다.
   */
  const [retryTick, setRetryTick] = useState(0);

  /**
   * 예약해 둔 재시도. **언마운트에서 지운다** — 남겨 두면 화면을 떠난 뒤에도 최장 1분간
   * 클로저가 살아 있다.
   */
  const retryTimer = useRef<ReturnType<typeof globalThis.setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (retryTimer.current !== null) globalThis.clearTimeout(retryTimer.current);
    },
    [],
  );

  /** 항목별 자동 재전송 시도 횟수. 메모리에만 둔다 — 새로 뜨면 다시 세는 것이 맞다. */
  const attempts = useRef(new Map<string, number>());
  const [isStalled, setIsStalled] = useState(false);

  useEffect(() => {
    const goOnline = (): void => {
      setIsOnline(true);
      /* 연결이 새로 섰으면 사정이 달라졌을 수 있다 — 시도 횟수를 다시 센다. */
      attempts.current.clear();
      setIsStalled(false);
      /* 이미 온라인으로 알고 있었더라도 깨운다 — 상태가 그대로면 효과가 돌지 않는다. */
      setRetryTick((tick) => tick + 1);
    };
    const goOffline = (): void => {
      setIsOnline(false);
    };

    globalThis.addEventListener('online', goOnline);
    globalThis.addEventListener('offline', goOffline);

    return () => {
      globalThis.removeEventListener('online', goOnline);
      globalThis.removeEventListener('offline', goOffline);
    };
    /* 의존성이 비어 있는 것은 의도다 — 리스너는 단말이 사는 동안 한 벌만 있으면 된다. */
  }, []);

  useEffect(() => {
    if (entries.length === 0 || !isOnline || draining.current || isStalled) return;

    draining.current = true;

    void (async () => {
      try {
        /* 맨 앞 한 건만 보낸다 — 결과가 상태를 바꾸고 이 효과가 다시 돌아 다음 건을 집는다. */
        const entry = entries[0];
        if (entry === undefined) return;

        let applied: ProductionResult | null = null;

        try {
          applied = await postEntry(client, entry);
        } catch (error) {
          /*
           * 통신이 끊긴 것이면 큐에 그대로 둔다 — 기다리면 풀린다. 다만 **가만히 두지는
           * 않는다**: 잠시 뒤 스스로 깨워 다시 시도한다. 연결 이벤트만 믿으면 「끊긴 적 없이
           * 실패한」 요청이 큐를 영원히 막는다.
           */
          if (!isRejected(error)) {
            const tried = (attempts.current.get(entry.idempotencyKey) ?? 0) + 1;
            attempts.current.set(entry.idempotencyKey, tried);

            /*
             * 상한을 넘었다 — 자동 재전송만 멈춘다. ⛔ 항목은 큐에 남긴다: 여기서 내리면
             * 작업자가 친 실적이 사라지고, 그것이 이 큐가 막으려는 일이다.
             */
            if (tried >= MAX_AUTO_ATTEMPTS) {
              setIsStalled(true);

              return;
            }

            /*
             * ⛔ **앞 예약을 덮어쓰지 않는다.** 손잡이를 하나만 들고 있으므로 확인 없이 덮으면
             * 앞 타이머는 아무도 끊지 못한 채 남아, 화면이 사라진 뒤에 발화한다.
             */
            if (retryTimer.current !== null) globalThis.clearTimeout(retryTimer.current);

            retryTimer.current = globalThis.setTimeout(() => {
              retryTimer.current = null;
              setRetryTick((tick) => tick + 1);
            }, retryDelayOf(tried));

            return;
          }

          setRejection(splitError(toApiError(error), SAVE_FIELDS, undefined));
        }

        /* 받아졌든 거부됐든 큐에서는 내린다. 거부는 **그 건만** 내린다. */
        attempts.current.delete(entry.idempotencyKey);
        setEntries((prev) => {
          const next = prev.filter((one) => one.idempotencyKey !== entry.idempotencyKey);
          writeStored(next);

          return next;
        });

        /* 출력·마감 같은 후속 단계는 서버 적용 뒤에만 이어진다. 큐 적재 성공과 섞지 않는다. */
        if (applied !== null) onAppliedRef.current?.(entry, applied);
      } finally {
        draining.current = false;
      }
    })();
  }, [client, entries, isOnline, isStalled, retryTick]);

  const enqueue = useCallback((workerNo: string, body: ProductionResultCreate): string => {
    setRejection(null);
    const idempotencyKey = createIdempotencyKey();
    setEntries((prev) => {
      const next = [...prev, { idempotencyKey, workerNo, body }];
      writeStored(next);

      return next;
    });

    return idempotencyKey;
  }, []);

  const clearRejection = useCallback((): void => {
    setRejection(null);
  }, []);

  const retryNow = useCallback((): void => {
    attempts.current.clear();
    setIsStalled(false);
    setRetryTick((tick) => tick + 1);
  }, []);

  const isPendingForLot = useCallback(
    (lotId: number): boolean =>
      entries.some((entry) =>
        entry.body.lotAllocations?.some((allocation) => allocation.lotId === lotId),
      ),
    [entries],
  );

  return {
    pendingCount: entries.length,
    isOnline,
    enqueue,
    rejection,
    clearRejection,
    isStalled,
    retryNow,
    isPendingForLot,
  };
};
