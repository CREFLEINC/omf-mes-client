import { Button, Dialog, Icon, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from 'react';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import {
  isNonEnglishInput,
  ScanKeyboardWarning,
  SCAN_FIELD_WARN_CLASS,
} from '../../patterns/scan-keyboard-warning';

const t = messages.inspectionDocuments.scan;

export interface LotScanProps {
  /** 어느 검사의 대기 의뢰를 찾는가 — IQC 판정 화면은 `IQC`. */
  inspectionTypeCode: string;
  /**
   * 찾은 의뢰를 고른다. 자재 관리 LOT 번호로 찾았으면 그 LOT id 를 함께 준다 — IQC 는 그 LOT 을 고른 채로 결과 추가 창을 연다
   * (사용자 지시 2026-11-16 · omf-all-around#274). 입하 LOT 번호 · 작업지시로 찾았으면 `null` — IQC 는 이때도 결과 추가 창을
   * 연다(사용자 지시 2026-11-30).
   */
  onFound: (inspectionRequestId: number, scannedLotId: number | null) => void;
  /**
   * 의뢰를 무엇으로 잇는가. 기본은 LOT 그 자체(IQC). PQC 의뢰는 작업지시 단위라 LOT 칸이 비어 있다 —
   * `workOrder` 면 생산 LOT 의 원천 작업지시로 의뢰를 찾는다(omf-all-around#135).
   */
  matchBy?: 'lot' | 'workOrder';
  /** 대기 의뢰가 없을 때의 말. 기본은 수입검사 문구다. */
  noRequestMessage?: string;
  /**
   * 바뀔 때마다 칸을 비우고 커서를 둔다 — 부품 IQC 가 제출한 뒤 다음 LOT 을 바로 스캔하게(사용자 지시 2026-10-30).
   * 처음 그릴 때(0)는 건드리지 않는다.
   */
  focusSignal?: number;
  /**
   * 입하 LOT 번호(`IL-…`)로도 검사를 연다(005 W-01-01 · T138) — 그 번호를 찾을 공장들. 주면 칸 이름이 「자재 관리 LOT
   * 스캔」이 된다(2026-11-30 — 이름에서 「입하 LOT」은 뺐지만 번호로 찾는 것은 그대로). 입하 LOT 조회는 공장이 필수라 화면이
   * 고른 공장(또는 범위 공장)을 넘긴다.
   */
  inboundLotPlantIds?: readonly number[];
}

/**
 * 칸이 흐린 안내 글을 다 보이는 폭(px) — 칸의 글꼴로 안내 글을 재고, 칸 테두리·안쪽 여백만큼 더한다.
 * 입력한 값이 길어져도 폭은 그대로다. 잴 수 없으면(시험 환경) `null` — 검색 줄 CSS 의 기본 폭을 쓴다.
 */
const usePlaceholderWidth = (
  inputRef: RefObject<HTMLInputElement | null>,
  placeholder: string,
): number | null => {
  const [width, setWidth] = useState<number | null>(null);
  useLayoutEffect(() => {
    const measure = (): void => {
      const input = inputRef.current;
      const cell = input?.closest('form')?.firstElementChild;
      const context = document.createElement('canvas').getContext('2d');
      if (!input || !cell || context === null) return;
      const style = getComputedStyle(input);
      context.font = style.font;
      const text = context.measureText(placeholder).width;
      const content =
        input.clientWidth -
        Number.parseFloat(style.paddingLeft) -
        Number.parseFloat(style.paddingRight);
      const frame = cell.getBoundingClientRect().width - content;
      if (!Number.isFinite(text) || text <= 0 || !Number.isFinite(frame)) return;
      setWidth(Math.ceil(text + frame + 4));
    };
    measure();
    /* 웹 글꼴이 늦게 오면 폭이 달라진다 — 다 받은 뒤 한 번 더 잰다. */
    void document.fonts?.ready.then(measure);
  }, [inputRef, placeholder]);
  return width;
};

/** 스캐너가 글자를 넣는 간격(ms) — 이보다 촘촘히 이어진 입력만 스캔으로 본다. 손으로 치는 속도는 이보다 느리다. */
const SCAN_KEY_GAP_MS = 60;
/** 마지막 글자 뒤 이만큼 조용하면 스캔이 끝난 것으로 본다(ms). */
const SCAN_IDLE_MS = 150;
/** 스캔으로 보는 가장 짧은 길이 — 빠르게 친 두세 글자를 스캔으로 잘못 읽지 않는다. */
const SCAN_MIN_CHARS = 6;

/**
 * 스캔이 끝나면 저절로 검색한다(사용자 지시 2026-11-30) — Enter 를 보내지 않는 스캐너는 번호만 넣고 멈춰, 검색 단추를 눌러야
 * 했다. 스캐너는 글자를 수십 ms 간격으로 몰아 넣는다 — 그런 입력이 `SCAN_MIN_CHARS` 자 넘게 이어진 뒤 잠깐 조용하면 검색한다.
 * 붙여넣기처럼 한 번에 들어온 긴 값도 같다. 손으로 천천히 친 번호는 건드리지 않는다(Enter · 검색 단추로 찾는다).
 */
const useScanEnd = (onScanEnd: () => void) => {
  const burst = useRef({ chars: 0, lastAt: 0 });
  const timer = useRef<number | null>(null);
  const latest = useRef(onScanEnd);
  latest.current = onScanEnd;

  const cancel = (): void => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    burst.current = { chars: 0, lastAt: 0 };
  };
  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  /** 칸 값이 바뀔 때마다 부른다 — 늘어난 글자 수를 받는다(지우면 0 이하). */
  const track = (added: number): void => {
    const now = performance.now();
    const isContinued = now - burst.current.lastAt <= SCAN_KEY_GAP_MS;
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    if (added <= 0) {
      burst.current = { chars: 0, lastAt: 0 };
      return;
    }
    burst.current = { chars: (isContinued ? burst.current.chars : 0) + added, lastAt: now };
    if (burst.current.chars < SCAN_MIN_CHARS) return;
    timer.current = window.setTimeout(() => {
      timer.current = null;
      burst.current = { chars: 0, lastAt: 0 };
      latest.current();
    }, SCAN_IDLE_MS);
  };

  return { track, cancel };
};

/** 입하 LOT 번호 머리 — `IL-YYYYMMDD-NNNN`(이전 데이터 `IL-MIG-…` 포함). 자재 관리 LOT 번호는 품목 코드로 시작한다. */
const INBOUND_LOT_PREFIX = 'IL-';

/** 생산 LOT 의 원천 유형 — 서버 `WORK_ORDER_LOT_SOURCE` 와 같은 값이다. */
const WORK_ORDER_SOURCE = 'WORK_ORDER';

/**
 * LOT 바코드로 검사 대상을 바로 연다(omf-all-around#58).
 *
 * ⭐ 스캐너가 번호를 치고 Enter 를 보내면 폼 제출로, Enter 없이 멈추면 스캔이 끝난 것을 알아채 찾는다(`useScanEnd`).
 *    찾으면 화면의 목록 조건은 그대로 두고 그 의뢰를 «선택»만 한다(조건을 바꾸면 사용자가 걸어 둔 조건이 말없이 사라진다).
 * ⚠ 대기·진행 중인 의뢰만 찾는다 — 끝난 검사는 검사실적 조회(W-03-05)에서 판정으로 거른다.
 * ⭐ 못 찾으면 칸에 남은 번호를 골라 둔다 — 다음 스캔이 덮어쓴다(뒤에 이어 붙지 않는다 · #133). 찾는 동안에도
 *    칸을 잠그지 않아(읽기 전용) 커서가 칸을 떠나지 않는다 — 잠그면 다음 스캔이 갈 곳을 잃는다.
 */
export const LotScan = ({
  inspectionTypeCode,
  onFound,
  matchBy = 'lot',
  noRequestMessage = t.noRequest,
  focusSignal = 0,
  inboundLotPlantIds,
}: LotScanProps) => {
  const inboundMode = inboundLotPlantIds !== undefined;
  const label = inboundMode ? t.inbound.label : t.label;
  const { client } = useApiClient();
  const [value, setValue] = useState('');
  /* 찾지 못한 까닭과 그때 스캔한 번호 — 알림 창으로 보인다(사용자 지시 2026-11-30 · 종전 칸 아래 글). */
  const [failure, setFailure] = useState<{ text: string; lotNo: string } | null>(null);
  const [isFinding, setIsFinding] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const placeholder = inboundMode ? t.inbound.placeholder : t.placeholder;
  const fieldWidth = usePlaceholderWidth(inputRef, placeholder);
  /* 영문 입력 상태가 아닌 채 스캔했는가 — 칸 아래 경고를 띄우고 찾지 않는다(사용자 지시 2026-11-30). */
  const nonEnglish = isNonEnglishInput(value);
  const keyboardWarningId = useId();
  useEffect(() => {
    if (focusSignal === 0) return;
    setValue('');
    setFailure(null);
    inputRef.current?.focus();
  }, [focusSignal]);

  const latestValue = useRef(value);
  latestValue.current = value;
  /* 못 찾으면 알림 창을 띄운다 — 스캔 칸 아래 작은 글은 스캔하는 사람 눈에 띄지 않았다(사용자 지시 2026-11-30). */
  const fail = (text: string): void => {
    setFailure({ text, lotNo: latestValue.current.trim() });
  };
  /* 알림 창을 닫으면 실패한 번호를 골라 둔다 — 다음 스캔이 그 자리를 덮어쓴다(뒤에 이어 붙지 않는다 · #133). */
  const dismissFailure = (): void => {
    setFailure(null);
    window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 0);
  };

  /** 입하 LOT 번호 → id — 공장마다 번호로 찾고 정확히 같은 것만 받는다. */
  const findInboundLotId = async (inboundLotNo: string): Promise<number | null> => {
    for (const plantId of inboundLotPlantIds ?? []) {
      const page = await runRequest(() =>
        client.GET('/logistics/inbound-lots', {
          params: { query: { plantId, q: inboundLotNo, page: 1, size: 5 } },
        }),
      );
      const hit = page.items.find((item) => item.inboundLotNo === inboundLotNo);
      if (hit !== undefined) return hit.inboundLotId;
    }
    return null;
  };

  /** 입하 LOT 의 대기·진행 IQC 의뢰를 연다(계약 §8 `inboundLotId` 조건). */
  const openInboundLot = async (inboundLotNo: string): Promise<void> => {
    const inboundLotId = await findInboundLotId(inboundLotNo);
    if (inboundLotId === null) {
      fail(t.inbound.notFound);
      return;
    }
    const requests = await runRequest(() =>
      client.GET('/quality/inspection-requests', {
        params: {
          query: { inspectionTypeCode, pendingOnly: true, inboundLotId, page: 1, size: 5 },
        },
      }),
    );
    const found = requests.items[0];
    if (found === undefined) {
      fail(t.inbound.noRequest);
      return;
    }
    setValue('');
    onFound(found.inspectionRequestId, null);
  };

  /* 찾는 중에 또 부르지 않는다 — 스캔 끝 알아채기와 스캐너의 Enter 가 겹쳐도 한 번만 찾는다. */
  const finding = useRef(false);
  /* 스캔 끝 알아채기가 부를 검색 — 아래에서 만든 `find` 를 가리킨다. */
  const findLatest = useRef<() => void>(() => undefined);
  const scanEnd = useScanEnd(() => findLatest.current());
  const find = async (): Promise<void> => {
    scanEnd.cancel();
    const lotNo = latestValue.current.trim();
    if (lotNo === '' || finding.current) return;
    /* 영문 입력 상태가 아니면 찾지 않는다 — 칸 아래 경고가 까닭을 말하고, 바뀐 글자는 골라 두어 다음 스캔이 덮어쓴다. */
    if (isNonEnglishInput(lotNo)) {
      inputRef.current?.focus();
      inputRef.current?.select();
      return;
    }
    finding.current = true;
    setFailure(null);
    setIsFinding(true);
    try {
      if (inboundMode && lotNo.toUpperCase().startsWith(INBOUND_LOT_PREFIX)) {
        await openInboundLot(lotNo);
        return;
      }
      const lots = await runRequest(() =>
        client.GET('/trace/lots', { params: { query: { lotNo, size: 5 } } }),
      );
      const lot = lots.items.find((item) => item.lotNo === lotNo);
      if (lot === undefined) {
        fail(t.notFound);
        return;
      }
      if (matchBy === 'workOrder' && lot.sourceTypeCode !== WORK_ORDER_SOURCE) {
        fail(noRequestMessage);
        return;
      }
      const target = matchBy === 'workOrder' ? { workOrderId: lot.sourceId } : { lotId: lot.lotId };
      const requests = await runRequest(() =>
        client.GET('/quality/inspection-requests', {
          params: {
            query: { inspectionTypeCode, pendingOnly: true, ...target, page: 1, size: 5 },
          },
        }),
      );
      const found = requests.items[0];
      if (found === undefined) {
        fail(noRequestMessage);
        return;
      }
      setValue('');
      onFound(found.inspectionRequestId, matchBy === 'lot' ? lot.lotId : null);
    } catch {
      fail(t.failed);
    } finally {
      finding.current = false;
      setIsFinding(false);
    }
  };
  findLatest.current = () => void find();

  return (
    <>
      <form
        className="form-actions"
        aria-label={label}
        /* 칸 폭 = 흐린 안내 글 폭(사용자 지시 2026-11-16 · omf-all-around#274) — 검색 줄 CSS 가 이 값을 쓴다. */
        style={
          fieldWidth === null
            ? undefined
            : ({ '--lot-scan-width': `${String(fieldWidth)}px` } as CSSProperties)
        }
        onSubmit={(event) => {
          event.preventDefault();
          void find();
        }}
      >
        <TextField
          /* 스캔 칸은 돋보기 대신 스캐너 아이콘(사용자 지시 2026-11-30). */
          leadingIcon={<Icon name="barcode_scanner" size={18} />}
          ref={inputRef}
          label={label}
          placeholder={placeholder}
          value={value}
          readOnly={isFinding}
          {...(nonEnglish
            ? {
                containerClassName: SCAN_FIELD_WARN_CLASS,
                'aria-invalid': true,
                'aria-describedby': keyboardWarningId,
              }
            : {})}
          onChange={(event) => {
            scanEnd.track(event.target.value.length - value.length);
            setValue(event.target.value);
          }}
        />
        <Button
          type="submit"
          variant="outlined"
          size="md"
          disabled={isFinding || value.trim() === '' || nonEnglish}
        >
          {t.find}
        </Button>
        {nonEnglish && <ScanKeyboardWarning id={keyboardWarningId} />}
      </form>
      {failure !== null && (
        <Dialog
          className="dialog-icon-not-found"
          open
          size="sm"
          showCloseButton={false}
          title={t.resultTitle}
          onClose={dismissFailure}
          footer={<Button onClick={dismissFailure}>{messages.common.confirm}</Button>}
        >
          <p className="dialog-text">{failure.text}</p>
          <p className="dialog-text lot-scan-failed-no">{failure.lotNo}</p>
        </Dialog>
      )}
    </>
  );
};
