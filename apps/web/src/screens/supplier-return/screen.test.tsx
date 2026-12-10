import { messages } from '@omf-mes/i18n';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { QueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../test/api-harness';
import { pickDate, pickDateRange } from '../../test/date-picker';
import {
  balanceFixtures,
  goodsIssue,
  goodsIssueLineFixtures,
  goodsReceiptFixtures,
  goodsReceiptLineFixtures,
  INTERNAL_IDS,
  itemFixtures,
  locationFixtures,
  lotFixtures,
  ON_HAND_9601,
  PARTNER_LABEL,
  partnerFixtures,
  uomFixtures,
  warehouseFixtures,
} from './fixtures';
import { SELECTION_KEYS } from './filters';
import { LOT_PAGE_SIZE } from './lookups';
import { BALANCE_PAGE_SIZE, balanceKeys, receiptKeys } from './queries';
import { SupplierReturnScreen } from './screen';
import { SessionProvider } from '../../patterns/session';

const t = messages.supplierReturn;

/**
 * **값 목록만 갈아 끼운다.**
 *
 * 자리표시 상수는 지금 **비어 있고**(`code-options.test.ts`가 그 사실을 고정한다) 비어 있는
 * 동안에는 「반품 처리」가 잠긴다. 그런데 이 화면의 값어치는 **잠금이 풀린 뒤에 무엇이
 * 일어나는가**에 있다 — 요청에 무엇이 실리는지, 전송 중에 무엇이 닫히는지, 성공·실패가
 * 어떻게 보이는지는 배열이 채워진 상태에서만 확인할 수 있다.
 *
 * 판정·선택지 만들기·검증은 실물 그대로이고 바뀌는 것은 「값 목록이 왔다」는 사실 하나다 —
 * 값 목록이 확정되면 실제로 그 한 가지만 달라진다. 매 테스트 앞에서 빈 배열로 되돌려,
 * 아무것도 채우지 않은 테스트는 **지금의 화면**을 본다.
 */
const { codeValues } = vi.hoisted(() => ({
  codeValues: {
    issueType: [] as string[],
    sourceDocumentType: [] as string[],
    destinationType: [] as string[],
    reason: [] as string[],
    receiptType: [] as string[],
    status: [] as string[],
  },
}));

vi.mock('./code-options', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./code-options')>();

  return {
    ...actual,
    PLACEHOLDER_SUPPLIER_RETURN_CODES: codeValues,
    withRuntimeSupplierReturnCodes: () => codeValues,
  };
});

vi.mock('./queries', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./queries')>();

  return {
    ...actual,
    useSupplierReturnCodeValues: () => ({ data: [], isError: false }),
  };
});

/** 지어낸 합성 코드. **계약의 `@example` 값을 쓰지 않는다** — 예시가 확정 값으로 읽히면 안 된다. */
const SAMPLE_ISSUE_TYPE = 'SAMPLE_ISSUE_TYPE_A';
const SAMPLE_SOURCE_TYPE = 'SAMPLE_SOURCE_TYPE_A';
/**
 * **도착지 유형만 합성값이 아니다.** 계약이 이 코드를 값 셋으로 좁혔고(#173) 요청 조립이
 * 계약 밖 값을 받으면 본문을 만들지 않는다 — 합성값을 심으면 전송 단언이 「보내지 않았다」로
 * 조용히 뒤집힌다. 공급사 반품의 도착지가 거래처라는 것도 #173이 표로 적었다.
 * 나머지 셋은 계약이 아직 `string`이라 합성값 그대로다.
 */
const DESTINATION_TYPE = 'PARTNER';
/** 도착지 유형 선택지에 보이는 이름 — 계약이 적은 이름이다(#360). 보내는 값은 `PARTNER` 그대로. */
const DESTINATION_TYPE_LABEL = t.codeNames.destinationType.PARTNER;
/** 계약 밖 도착지 유형. 자리표시가 열린 뒤에도 이런 값이 실리지 않는지 재는 데 쓴다. */
const OUT_OF_CONTRACT_DESTINATION_TYPE = 'SAMPLE_DESTINATION_TYPE_A';
const SAMPLE_REASON = 'SAMPLE_REASON_A';

const clearCodeLists = (): void => {
  codeValues.issueType = [];
  codeValues.sourceDocumentType = [];
  codeValues.destinationType = [];
  codeValues.reason = [];
  codeValues.receiptType = [];
  codeValues.status = [];
};

/** 값 목록이 확정된 뒤. **배열만 채운다** — 다른 자리는 손대지 않는다. */
const fillCodeLists = (): void => {
  codeValues.issueType = [SAMPLE_ISSUE_TYPE];
  codeValues.sourceDocumentType = [SAMPLE_SOURCE_TYPE];
  codeValues.destinationType = [DESTINATION_TYPE];
  codeValues.reason = [SAMPLE_REASON];
};

beforeEach(clearCodeLists);

const ROUTE = '/logistics/supplier-return';
const LIST_PATH = '/logistics/goods-receipts';
const DETAIL_PATH = '/logistics/goods-receipts/9001';
const OTHER_DETAIL_PATH = '/logistics/goods-receipts/9002';
const MISSING_DETAIL_PATH = '/logistics/goods-receipts/9003';
/**
 * 계약에 있는 **입고 라인 전용 경로**. **이 화면은 부르지 않는다** — 상세가 라인을 함께 준다.
 * 스텁을 두지 않으면 하네스가 던져 「부르지 않았다」와 「불렀는데 실패했다」가 구분되지 않는다.
 */
const LINES_PATH = '/logistics/goods-receipts/9001/lines';
/** 반품 처리(쓰기)와 그 뒤 회차가 쓸 경로. **이 회차에는 하나도 나가지 않는다.** */
const ISSUES_PATH = '/logistics/goods-issues';
const BALANCES_PATH = '/inventory/balances';
const PARTNERS_PATH = '/mdm/partners';

const WAREHOUSES_PATH = '/mdm/warehouses';
/** 품목만 번호마다 상세를 부른다 — 경로가 하나가 아니라 번호마다 하나다. */
const itemPath = (itemId: number): string => `/mdm/items/${String(itemId)}`;
/** 줄이 가리키는 품목 둘. 같은 품목을 실은 줄이 둘이어도 경로는 품목마다 하나다. */
const ITEM_PATHS = itemFixtures.map((item) => itemPath(item.itemId));
const UOMS_PATH = '/mdm/uoms';
const LOTS_PATH = '/trace/lots';
const LOCATIONS_PATH = '/mdm/locations';

/**
 * 라인 전용 경로의 응답에만 있는 수량. 화면이 그 경로를 쓰지 않음을 **두 방향으로** 굳힌다 —
 * ① 그 경로 요청이 0회 ② 이 수량이 화면 어디에도 나타나지 않음.
 */
const LINES_PATH_MARKER_QTY = 777;

const WAREHOUSE_LABEL = 'SAMPLE-WH-01 · 합성 창고 가';
const ITEM_LABEL = 'SAMPLE-ITEM-01 · 합성 품목 가';
const ITEM_LABEL_B = 'SAMPLE-ITEM-02 · 합성 품목 나';
/* 라인 표는 품목코드 · 품목명을 두 열로 나눠 보인다(사용자 지시 2026-11-24). */
/* 줄 표는 품목코드만 보인다(품목명 열 없음 · 2026-12-10) — 줄이 그려졌는지는 코드로 잰다. */
const ITEM_CODE = 'SAMPLE-ITEM-01';
const ITEM_CODE_B = 'SAMPLE-ITEM-02';
const UOM_LABEL = 'SAMPLE-EA';
const LOCATION_LABEL = 'SAMPLE-LOC-A1 · 합성 열 가1';

interface RecordedRequest {
  method: string;
  url: URL;
  /** 실제로 실려 나간 헤더. **보내지 않았음**을 증명하려면 보낼 수 있는 자리를 봐야 한다. */
  headers: Headers;
  /**
   * 쓰기 요청의 본문. 읽기에는 `null`이다.
   *
   * **실제로 나간 요청을 본다.** 이 회차에서는 그 목록에 쓰기가 하나도 없다는 것이 단언이다.
   */
  body: unknown;
}

/**
 * 요청을 기록하면서 스텁 규칙으로 응답한다. 규칙에 없는 요청은 하네스가 던져 스텁 누락을 드러낸다.
 *
 * `hold`에 든 경로는 **기록한 뒤에** 붙잡아 둔다 — 「기다리는 동안 무엇이 보이는가」를
 * 판정하려면 응답이 오기 전에 이미 기록돼 있어야 한다.
 */
const createRecordingFetch = (
  routes: StubRoute[],
  hold: string[] = [],
): { fetch: StubFetch; requests: RecordedRequest[]; release: () => void } => {
  const requests: RecordedRequest[] = [];
  const stub = createStubFetch(routes);
  let release = (): void => {
    /* 아래 Promise 생성자가 곧바로 채운다. */
  };
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });

  const fetch: StubFetch = async (request) => {
    /* 본문은 한 번만 읽을 수 있다 — 복제해 읽어야 스텁이 같은 요청을 다시 다룰 수 있다. */
    const body: unknown = request.method === 'GET' ? null : await request.clone().json();

    requests.push({
      method: request.method,
      url: new URL(request.url),
      headers: new Headers(request.headers),
      body,
    });

    if (hold.includes(new URL(request.url).pathname)) await gate;

    return stub(request);
  };

  return {
    fetch,
    requests,
    release: () => {
      release();
    },
  };
};

const isGet = (request: Request, pathname: string): boolean =>
  request.method === 'GET' && new URL(request.url).pathname === pathname;

const listBody = (
  items: unknown[],
  page: Partial<{ page: number; size: number; total: number }> = {},
) => ({ items, page: { page: 1, size: 50, total: items.length, ...page } });

const listRoute = (
  items: unknown[] = goodsReceiptFixtures,
  page?: Partial<{ page: number; size: number; total: number }>,
): StubRoute => ({
  match: (request) => isGet(request, LIST_PATH),
  respond: () => jsonResponse(listBody(items, page)),
});

const failingListRoute = (status: number, body: unknown = { message: '' }): StubRoute => ({
  match: (request) => isGet(request, LIST_PATH),
  respond: () => jsonResponse(body, { status }),
});

/**
 * 부를 때마다 **내용이 달라지는** 목록.
 *
 * 다시 부르기가 같은 본문을 돌려주면 캐시가 구조 공유로 **같은 참조를 그대로 유지**해,
 * 「목록 응답이 도착하면 치던 값이 되돌아간다」는 결함이 드러나지 않는다.
 */
const changingListRoute = (): StubRoute => {
  let call = 0;

  return {
    match: (request) => isGet(request, LIST_PATH),
    respond: () => {
      call += 1;

      return jsonResponse(
        listBody(goodsReceiptFixtures, { total: goodsReceiptFixtures.length + call }),
      );
    },
  };
};

const detailBody = (receiptIndex = 0, lines: unknown[] = goodsReceiptLineFixtures) => ({
  goodsReceipt: goodsReceiptFixtures[receiptIndex],
  lines,
});

const detailRoute = (lines: unknown[] = goodsReceiptLineFixtures): StubRoute => ({
  match: (request) => isGet(request, DETAIL_PATH),
  respond: () => jsonResponse(detailBody(0, lines)),
});

/** 부를 때마다 **입고번호가 달라지는** 상세. 상세가 **실제로 다시 왔는지**를 재는 잣대다. */
const changingDetailRoute = (): StubRoute => {
  let call = 0;

  return {
    match: (request) => isGet(request, DETAIL_PATH),
    respond: () => {
      call += 1;

      return jsonResponse({
        goodsReceipt: {
          ...goodsReceiptFixtures[0],
          statusCode: `SAMPLE_GR_STATUS_CALL_${String(call)}`,
        },
        lines: goodsReceiptLineFixtures,
      });
    },
  };
};

/**
 * 부를 때마다 **줄 구성이 달라지는** 상세 — 둘째 호출부터 첫 줄이 빠진다.
 *
 * **헤더만 바꾸는 스텁으로는 이 갈래를 재지 못한다.** 캐시의 구조 공유가 내용이 같은 `lines`
 * 배열의 **참조를 그대로 유지**하므로, 되돌림 의존성에 라인 배열을 넣어도 effect가 깨어나지
 * 않는다 — 결함이 있는데 아무도 울지 않는다.
 *
 * 이 상태는 실제로 일어난다: **다른 사람이 그 줄을 먼저 반품한 뒤** 사용자가 「다시 조회」를
 * 누르는 형태다.
 */
const changingLinesRoute = (): StubRoute => {
  let call = 0;

  return {
    match: (request) => isGet(request, DETAIL_PATH),
    respond: () => {
      call += 1;

      return jsonResponse(
        detailBody(0, call === 1 ? goodsReceiptLineFixtures : goodsReceiptLineFixtures.slice(1)),
      );
    },
  };
};

const otherDetailRoute = (): StubRoute => ({
  match: (request) => isGet(request, OTHER_DETAIL_PATH),
  respond: () => jsonResponse({ goodsReceipt: goodsReceiptFixtures[1], lines: [] }),
});

const missingDetailRoute = (): StubRoute => ({
  match: (request) => isGet(request, MISSING_DETAIL_PATH),
  respond: () => jsonResponse({ message: '' }, { status: 404 }),
});

const failingDetailRoute = (status = 500): StubRoute => ({
  match: (request) => isGet(request, DETAIL_PATH),
  respond: () => jsonResponse({ message: '' }, { status }),
});

/** 라인 전용 경로. **부를 수 있게 두는 것이 요점이다** — 부르지 않음을 증명하기 위해서다. */
const linesPathRoute = (): StubRoute => ({
  match: (request) => isGet(request, LINES_PATH),
  respond: () =>
    jsonResponse({
      items: [
        {
          ...goodsReceiptLineFixtures[0],
          goodsReceiptLineId: 9411,
          receiptQty: LINES_PATH_MARKER_QTY,
        },
      ],
    }),
});

/** 거래처(공급사) 목록 — 반품 정보의 선택칸이 쓴다. */
const partnersRoute = (
  items: unknown[] = partnerFixtures,
  page?: Partial<{ page: number; size: number; total: number }>,
): StubRoute => ({
  match: (request) => isGet(request, PARTNERS_PATH),
  respond: () => jsonResponse(listBody(items, page)),
});

const failingPartnersRoute = (): StubRoute => ({
  match: (request) => isGet(request, PARTNERS_PATH),
  respond: () => jsonResponse({ message: '' }, { status: 500 }),
});

/** 반품 처리(쓰기)의 성공 응답. **서버가 되돌려 준 줄이 화면이 보낸 줄과 다르다** — 결과 구획이 응답을 그리는지 재려면 달라야 한다. */
const postRoute = (): StubRoute => ({
  match: (request) => request.method === 'POST' && new URL(request.url).pathname === ISSUES_PATH,
  respond: () =>
    jsonResponse(
      { goodsIssue: goodsIssue(), lines: goodsIssueLineFixtures },
      { status: 201, headers: { ETag: '42' } },
    ),
});

/** 실패 네 갈래 중 응답이 있는 셋. 네트워크 갈래는 스텁이 던져 만든다. */
const failingPostRoute = (status: number, body: unknown = { message: '' }): StubRoute => ({
  match: (request) => request.method === 'POST' && new URL(request.url).pathname === ISSUES_PATH,
  respond: () => jsonResponse(body, { status }),
});

const brokenPostRoute = (): StubRoute => ({
  match: (request) => request.method === 'POST' && new URL(request.url).pathname === ISSUES_PATH,
  respond: () => {
    throw new TypeError('Failed to fetch');
  },
});

/** 재고 잔액은 **품목마다** 부른다 — 요청의 `itemId`에 맞는 것만 돌려준다. */
const balancesRoute = (
  page?: Partial<{ page: number; size: number; total: number }>,
): StubRoute => ({
  match: (request) => isGet(request, BALANCES_PATH),
  respond: (request) => {
    const itemId = new URL(request.url).searchParams.get('itemId');
    const items = balanceFixtures.filter((balance) => String(balance.itemId) === itemId);

    return jsonResponse(listBody(items, page));
  },
});

const failingBalancesRoute = (): StubRoute => ({
  match: (request) => isGet(request, BALANCES_PATH),
  respond: () => jsonResponse({ message: '' }, { status: 500 }),
});

/**
 * 부를 때마다 **보유 수량이 줄어드는** 잔액 — 다른 사람이 그 LOT을 먼저 반품한 형태다.
 *
 * 「다시 조회」가 잔액을 실제로 다시 부르고 **그 응답을 화면에 반영하는지**를 재려면 값이
 * 달라져야 한다. 같은 본문이 돌아오면 요청 수만 늘고 글자는 그대로라, 응답을 버리는 결함과
 * 구분되지 않는다.
 */
const changingBalancesRoute = (): StubRoute => {
  const callsByItem = new Map<string, number>();

  return {
    match: (request) => isGet(request, BALANCES_PATH),
    respond: (request) => {
      const itemId = new URL(request.url).searchParams.get('itemId') ?? '';
      const call = (callsByItem.get(itemId) ?? 0) + 1;

      callsByItem.set(itemId, call);

      /* 9601은 소유 구분으로 두 줄이라 줄마다 5씩 빠지면 합계가 10 줄어든다. */
      const items = balanceFixtures
        .filter((balance) => String(balance.itemId) === itemId)
        .map((balance) =>
          balance.lotId === 9601
            ? { ...balance, onHandQty: balance.onHandQty - (call - 1) * 5 }
            : balance,
        );

      return jsonResponse(listBody(items));
    },
  };
};

const lookupRoute = (
  pathname: string,
  items: unknown[],
  page?: Partial<{ page: number; size: number; total: number }>,
): StubRoute => ({
  match: (request) => isGet(request, pathname),
  respond: () => jsonResponse(listBody(items, page)),
});

/** 자재 LOT은 **품목마다** 부른다 — 요청의 `itemId`에 맞는 것만 돌려준다. */
const lotsRoute = (page?: Partial<{ page: number; size: number; total: number }>): StubRoute => ({
  match: (request) => isGet(request, LOTS_PATH),
  respond: (request) => {
    const itemId = new URL(request.url).searchParams.get('itemId');
    const items =
      itemId === null ? lotFixtures : lotFixtures.filter((lot) => String(lot.itemId) === itemId);

    return jsonResponse(listBody(items, page));
  },
});

const failingLookupRoute = (pathname: string): StubRoute => ({
  match: (request) => isGet(request, pathname),
  respond: () => jsonResponse({ message: '' }, { status: 500 }),
});

/**
 * 품목 **하나만** 실패하는 자재 LOT 조회.
 *
 * 품목마다 한 번씩 부르므로 **일부만 실패하는 것이 정상 갈래**다. 그때 집계가 「하나라도
 * 실패하면 실패」가 아니면, 실패한 품목의 LOT이 **「이름 불러오기 실패」가 아니라
 * 「알 수 없음」**으로 찍힌다 — 이 화면이 그 문구를 *값이 잘못됐다는 신호*로 정의해 두었으므로
 * **#47이 그대로 재생산된다.**
 */
const partialFailingLotsRoute = (failingItemId: string): StubRoute => ({
  match: (request) => isGet(request, LOTS_PATH),
  respond: (request) => {
    const itemId = new URL(request.url).searchParams.get('itemId');

    if (itemId === failingItemId) return jsonResponse({ message: '' }, { status: 500 });

    return jsonResponse(listBody(lotFixtures.filter((lot) => String(lot.itemId) === itemId)));
  },
});

/** 참조 다섯. 화면이 이름으로 풀 수 있는 정상 상태다. */
const lookupRoutes = (): StubRoute[] => [
  lookupRoute(WAREHOUSES_PATH, warehouseFixtures),
  ...itemFixtures.map((item) => ({
    /* 품목 상세는 봉투로 온다 — 그 모양까지 여기서 굳힌다. */
    match: (request: Request) => isGet(request, itemPath(item.itemId)),
    respond: () => jsonResponse({ item, editability: {} }),
  })),
  lookupRoute(UOMS_PATH, uomFixtures),
  lotsRoute(),
  lookupRoute(LOCATIONS_PATH, locationFixtures),
];

/** 이 화면이 닿을 수 있는 경로를 전부 스텁으로 둔 한 벌. */
const allRoutes = (extra: StubRoute[] = []): StubRoute[] => [
  ...extra,
  listRoute(),
  detailRoute(),
  otherDetailRoute(),
  missingDetailRoute(),
  linesPathRoute(),
  balancesRoute(),
  partnersRoute(),
  postRoute(),
  ...lookupRoutes(),
];

/** 주소가 실제로 어떻게 바뀌는지 본다 — 수명 표를 판정할 유일한 근거다. */
const LocationProbe = () => {
  const location = useLocation();

  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
};

/**
 * **화면 바깥에서** 주소를 갈아 끼운다. 뒤로가기·앞으로가기·주소 직접 편집이 이 경로다 —
 * 셋 모두 화면의 클릭 핸들러를 거치지 않고 검색 파라미터만 바뀐다.
 */
const SearchProbe = ({ to }: { to: string }) => {
  const [, setSearchParams] = useSearchParams();

  return (
    <button
      type="button"
      onClick={() => {
        setSearchParams(new URLSearchParams(to));
      }}
    >
      주소 이동
    </button>
  );
};

/**
 * 한 칸 뒤로 간다. **히스토리가 몇 칸 늘었는지를 판정하는 유일한 수단**이다 —
 * 기억 라우터는 브라우저 히스토리를 쓰지 않아 `window.history.back()`이 닿지 않는다.
 */
const BackProbe = () => {
  const navigate = useNavigate();

  return (
    <button
      type="button"
      onClick={() => {
        void navigate(-1);
      }}
    >
      뒤로
    </button>
  );
};

const renderScreen = (
  routes: StubRoute[],
  search = '',
  navigateTo = '',
  hold: string[] = [],
): {
  requests: RecordedRequest[];
  queryClient: QueryClient;
  release: () => void;
  user: ReturnType<typeof userEvent.setup>;
} => {
  const { fetch, requests, release } = createRecordingFetch(routes, hold);

  const { queryClient } = renderWithProviders(
    <>
      <SessionProvider>
        <SupplierReturnScreen />
      </SessionProvider>
      <LocationProbe />
      <BackProbe />
      <SearchProbe to={navigateTo} />
    </>,
    { fetch, route: `${ROUTE}${search}`, session: null },
  );

  return { requests, queryClient, release, user: userEvent.setup() };
};

const requestsTo = (requests: RecordedRequest[], pathname: string): RecordedRequest[] =>
  requests.filter((request) => request.url.pathname === pathname);

/**
 * 이 화면이 부를 수 있는 경로 전부.
 *
 * **여기 없는 경로로 나간 요청은 그 자체가 결함이다** — 경로마다 세는 단언은 **예상 경로 집합
 * 밖으로** 나간 요청을 하나도 보지 못한다. 「고르지 않았는데 상세를 부른다」가 `…/0`처럼
 * 대체값을 단 경로로 나가면 목록 계수에도 상세 계수에도 걸리지 않는다.
 */
const KNOWN_PATHS = [
  LIST_PATH,
  DETAIL_PATH,
  OTHER_DETAIL_PATH,
  MISSING_DETAIL_PATH,
  WAREHOUSES_PATH,
  ...ITEM_PATHS,
  UOMS_PATH,
  LOTS_PATH,
  LOCATIONS_PATH,
  BALANCES_PATH,
  PARTNERS_PATH,
  /** 이 회차에 생긴 유일한 쓰기. **경로가 하나뿐**이라 이 목록에 드는 것이 곧 규칙이다. */
  ISSUES_PATH,
];

/** 확립 규칙 「요청 계수는 경로 전체를 센다」의 단언 형태 — 기록만이 아니라 **판정도** 전체를 본다. */
const expectNoUnknownPath = (requests: RecordedRequest[]): void => {
  expect(
    requests
      .filter((request) => !KNOWN_PATHS.includes(request.url.pathname))
      .map((request) => `${request.method} ${request.url.pathname}`),
  ).toEqual([]);
};

/**
 * 화면이 **쓸모없는 실패를 만들지 않았는가.**
 *
 * 성립하지 않는 조회를 불러 두면 요청이 나가지 않아도 그 쿼리는 실패로 앉는다 — 지금은
 * 아래 구획이 그 실패보다 「아직 고르지 않았다」를 먼저 보아 눈에 띄지 않지만, 갈래 차례가
 * 한 번만 바뀌면 **고르지도 않았는데 실패 배너가 서는** 화면이 된다.
 * 요청 수만 세는 단언은 이 자리를 보지 못한다.
 */
const expectNoFailedQuery = (queryClient: QueryClient): void => {
  expect(
    queryClient
      .getQueryCache()
      .getAll()
      .filter((query) => query.state.status === 'error')
      .map((query) => JSON.stringify(query.queryKey)),
  ).toEqual([]);
};

const currentLocation = (): string => screen.getByTestId('location').textContent ?? '';

/**
 * 위·아래 구획의 표를 차례로 집는다.
 *
 * **형 단언으로 누르지 않는다** — 표가 없으면 무엇을 집으려 했는지 말하고 세운다.
 * `as`로 누르면 없을 때 `within(undefined)`가 내는 알아보기 힘든 실패로 바뀐다.
 */
const tableAt = (index: number, label: string): HTMLElement => {
  const table = screen.getAllByRole('table')[index];

  if (table === undefined) throw new Error(`${label} 표가 없다`);

  return table;
};

const listTable = (): HTMLElement => tableAt(0, '입고 전표 목록');

const lineTable = (): HTMLElement => tableAt(1, '입고 라인');

const selectReceipt = async (
  user: ReturnType<typeof userEvent.setup>,
  goodsReceiptNo: string,
): Promise<void> => {
  await user.click(screen.getByRole('button', { name: t.actions.selectRow(goodsReceiptNo) }));
};

const search = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await user.click(screen.getByRole('button', { name: messages.common.search }));
};

const refresh = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await user.click(screen.getByRole('button', { name: t.actions.refresh }));
};

const selectBox = (ordinal: number): HTMLElement =>
  screen.getByRole('checkbox', { name: t.lineTable.selectLabel(ordinal) });

const qtyBox = (ordinal: number): HTMLElement =>
  screen.getByRole('textbox', { name: t.lineTable.returnQtyLabel(ordinal) });

/** 아래 구획이 그려질 때까지 기다린다 — 참조 이름이 풀린 시점이 그 신호다. */
const openReceipt = async (
  user: ReturnType<typeof userEvent.setup>,
  goodsReceiptNo = 'GR-2026-900001',
): Promise<void> => {
  await selectReceipt(user, goodsReceiptNo);
  await screen.findAllByText(ITEM_CODE);
};

/**
 * 두 구획 어디에도 내부 번호가 새지 않았는지 본다. 짝이 되는 「이름은 보인다」와 함께 쓴다.
 *
 * **주소는 세지 않는다.** 고른 전표의 번호는 주소 키(`gr`)로 실리는데, 그것은 표시가 아니라
 * 주소 지정 수단이다 — 새로고침·뒤로가기·공유가 같은 대상을 열려면 어딘가에 실려야 하고,
 * 사용자 대면 번호로는 상세 경로를 조립할 수 없다(계약이 내부 번호를 받는다).
 */
const expectNoInternalIds = (): void => {
  const panes = [
    screen.getByRole('region', { name: t.panes.list }),
    screen.getByRole('region', { name: t.panes.lines }),
  ];

  for (const pane of panes) {
    for (const id of INTERNAL_IDS) {
      expect(pane.textContent ?? '').not.toContain(id);
    }
  }
};

/** 반품 처리 버튼. 잠긴 채로도 잡히므로 **잠금과 사유를 함께** 잰다. */
const submitButton = (): HTMLElement => screen.getByRole('button', { name: t.actions.submit });

const discardButton = (): HTMLElement =>
  screen.getByRole('button', { name: t.actions.discardDrafts });

/** 실제로 나간 쓰기. **경로와 method를 함께** 본다 — 한쪽만 세면 다른 경로의 쓰기를 놓친다. */
const issueRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requests.filter((request) => request.method === 'POST' && request.url.pathname === ISSUES_PATH);

const chooseOption = async (
  user: ReturnType<typeof userEvent.setup>,
  fieldLabel: string,
  optionLabel: string,
): Promise<void> => {
  await user.click(screen.getByRole('combobox', { name: fieldLabel }));
  await user.click(screen.getByRole('option', { name: optionLabel }));
};

/**
 * 시각 입력칸에 값을 넣는다. **글자 단위로 치지 않는다** — `type="time"`은 시·분 세그먼트를
 * 따로 받아 `09:12`를 그대로 치면 마지막 글자만 분에 남는다.
 */
const setIssuedTime = (value: string): void => {
  fireEvent.change(screen.getByLabelText(t.fields.issuedTime), { target: { value } });
};

/** 반품 정보를 전부 채운다. **코드 값 목록이 채워져 있어야** 고를 수 있다. */
const fillReturnForm = async (
  user: ReturnType<typeof userEvent.setup>,
  destinationType: string = DESTINATION_TYPE,
): Promise<void> => {
  await chooseOption(user, t.fields.supplier, PARTNER_LABEL);
  await chooseOption(user, t.fields.issueType, SAMPLE_ISSUE_TYPE);
  await chooseOption(user, t.fields.sourceDocumentType, SAMPLE_SOURCE_TYPE);
  await chooseOption(
    user,
    t.fields.destinationType,
    destinationType === DESTINATION_TYPE ? DESTINATION_TYPE_LABEL : destinationType,
  );
  await chooseOption(user, t.fields.reason, SAMPLE_REASON);
  await pickDate(user, screen.getByLabelText(t.fields.issuedDate), '2026-08-06');
  setIssuedTime('09:12');
};

/** 줄 하나를 고르고 수량을 친 상태. 보낼 것이 갖춰지기 직전까지 간다. */
const pickLine = async (
  user: ReturnType<typeof userEvent.setup>,
  ordinal = 1,
  qty = '30',
): Promise<void> => {
  await user.click(selectBox(ordinal));
  await user.type(qtyBox(ordinal), qty);
};

/** 「반품 처리」가 열린 상태까지 — 값 목록을 채우고 줄·수량·반품 정보를 모두 넣는다. */
const setupReadyToSubmit = async (
  routes: StubRoute[] = allRoutes(),
  search = '',
  navigateTo = '',
  hold: string[] = [],
): Promise<ReturnType<typeof renderScreen>> => {
  fillCodeLists();

  const rendered = renderScreen(routes, search, navigateTo, hold);

  /*
   * **주소가 이미 전표를 가리키면 누르지 않는다** — 그 상태에서 선택 버튼을 누르면 고른 것을
   * 도로 푼다. 아래 구획이 열린 신호(참조 이름이 풀린 것)를 두 길에서 똑같이 기다린다.
   */
  if (search.includes(`${SELECTION_KEYS.goodsReceipt}=`)) {
    await screen.findAllByText(ITEM_CODE);
  } else {
    await screen.findByText('GR-2026-900001');
    await openReceipt(rendered.user);
  }

  await pickLine(rendered.user);
  await fillReturnForm(rendered.user);

  return rendered;
};

const openConfirm = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await user.click(submitButton());
};

const confirmSubmit = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await user.click(
    within(screen.getByRole('dialog')).getByRole('button', { name: t.actions.confirmSubmit }),
  );
};

describe('SupplierReturnScreen — 첫 진입 조회', () => {
  /*
   * **M01** — 기본 기간을 심으면 첫 요청에 날짜가 실리고, 사용자는 왜 그 기간만 보이는지
   * 화면 어디에서도 읽을 수 없다(W-01-09가 세운 규칙).
   */
  it('목록 요청이 1회 나가고 조건이 하나도 실리지 않는다', async () => {
    const { requests } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');

    const list = requestsTo(requests, LIST_PATH);

    expect(list).toHaveLength(1);
    expect(list[0]?.url.searchParams.has('receiptDateFrom')).toBe(false);
    expect(list[0]?.url.searchParams.has('receiptDateTo')).toBe(false);
    /* 짝 방향 — 조건 자체가 하나도 실리지 않는다. */
    expect([...(list[0]?.url.searchParams.keys() ?? [])]).toEqual([]);
  });

  it('조건을 심지 않고 주소를 그대로 둔다', async () => {
    renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');

    expect(currentLocation()).toBe(ROUTE);
  });

  it('결과가 표에 그려지고 배너가 없다', async () => {
    renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');

    expect(within(listTable()).getAllByRole('row')).toHaveLength(goodsReceiptFixtures.length + 1);
    expect(screen.queryByText(messages.httpError.loadTitle)).not.toBeInTheDocument();
  });

  /**
   * **M16** — `gr`가 없으면 상세 조회는 성립하지 않는다. 부르면 화면이 스스로 만든 실패를
   * 사용자에게 보이게 된다(W-01-07 Minor의 형태).
   */
  it('전표를 고르기 전에는 상세를 부르지 않는다', async () => {
    const { requests } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');

    expect(requestsTo(requests, DETAIL_PATH)).toHaveLength(0);
  });

  /**
   * 라인 표가 쓰는 참조 넷은 아래 구획만 쓴다. 그 표 자체가 상세 응답을 기다리므로 미리
   * 받아 둘 이득이 없고, 고르기 전에 부르면 첫 진입의 요청 수가 이유 없이 는다.
   */
  it('전표를 고르기 전에는 품목·단위·LOT·위치를 부르지 않는다', async () => {
    const { requests } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');

    for (const path of [...ITEM_PATHS, UOMS_PATH, LOTS_PATH, LOCATIONS_PATH]) {
      expect(requestsTo(requests, path)).toHaveLength(0);
    }

    /* 짝 방향 — 창고는 첫 진입에 실제로 나갔다(아무것도 안 불러서 통과한 것이 아니다). */
    expect(requestsTo(requests, WAREHOUSES_PATH)).toHaveLength(1);
  });

  /**
   * **C15** — 이 회차는 대상을 보는 데까지다. 되돌릴 수 없는 쓰기는 결과 구획과 함께
   * 나가야 하므로 여기서는 어떤 쓰기도 나가지 않는다.
   */
  it('어떤 쓰기 요청도 보내지 않는다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await selectReceipt(user, 'GR-2026-900001');
    await screen.findAllByText(ITEM_CODE);

    expect(requestsTo(requests, ISSUES_PATH)).toHaveLength(0);
    expect(requests.map((request) => request.method)).toEqual(requests.map(() => 'GET'));
    /* 본문이 실린 요청도 없다 — method만 세면 다른 경로의 쓰기를 놓친다. */
    expect(requests.map((request) => request.body)).toEqual(requests.map(() => null));
    /* 짝 방향 — 읽기는 실제로 나갔다(아무 요청도 없어서 통과한 것이 아니다). */
    expect(requests.length).toBeGreaterThan(0);
  });

  /**
   * **C19의 여섯째 참조** — 거래처는 **반품 정보 구획**이 쓴다. 그 구획도 상세 응답을
   * 기다리므로 고르기 전에 부르면 첫 진입의 요청 수만 이유 없이 는다.
   */
  it('전표를 고르기 전에는 거래처를 부르지 않는다', async () => {
    const { requests } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');

    expect(requestsTo(requests, PARTNERS_PATH)).toHaveLength(0);
  });

  /** 짝 방향 — 고른 뒤에는 **한 번** 부른다(아예 안 부르는 것이 아니다). */
  it('전표를 고르면 거래처를 한 번 부른다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    await waitFor(() => {
      expect(requestsTo(requests, PARTNERS_PATH)).toHaveLength(1);
    });

    /* 미사용 거래처를 함께 받지 않는다 — **고르는 값**이라 읽는 참조와 갈린다. */
    expect(requestsTo(requests, PARTNERS_PATH)[0]?.url.searchParams.has('includeInactive')).toBe(
      false,
    );
  });

  /**
   * **M25** — 잔액 조회는 고른 전표의 **창고와 품목**이 있어야 성립한다. `enabled`를 없애면
   * 없는 창고의 조건으로 요청이 나가고, 화면이 스스로 만든 실패를 사용자에게 보이게 된다.
   */
  it('전표를 고르기 전에는 잔액을 부르지 않는다', async () => {
    const { requests } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');

    expect(requestsTo(requests, BALANCES_PATH)).toHaveLength(0);
    /* **경로 전체를 센다** — 대체값을 단 다른 경로로 새어 나간 요청도 잡는다. */
    expectNoUnknownPath(requests);
  });
});

describe('SupplierReturnScreen — 주소가 조건을 소유한다', () => {
  /** **M02** — 컴포넌트 상태로만 들고 있으면 새로고침·뒤로가기·공유가 같은 결과를 내지 못한다. */
  it('조회를 누르면 조건이 주소에 실린다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await user.type(screen.getByLabelText(t.fields.q), 'GR-2026');
    await search(user);

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?q=GR-2026`);
    });
  });

  it('기간을 고르면 주소와 요청에 함께 실린다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await pickDateRange(
      user,
      screen.getByLabelText(t.fields.periodFrom),
      screen.getByLabelText(t.fields.periodTo),
      '2026-08-01',
      '2026-08-05',
    );
    await search(user);

    await waitFor(() => {
      expect(currentLocation()).toContain('from=2026-08-01');
    });

    const list = requestsTo(requests, LIST_PATH);
    const last = list[list.length - 1];

    expect(last?.url.searchParams.get('receiptDateFrom')).toBe('2026-08-01');
    expect(last?.url.searchParams.get('receiptDateTo')).toBe('2026-08-05');
  });

  it('그 주소로 다시 들어가면 같은 조건으로 조회한다', async () => {
    const { requests } = renderScreen(allRoutes(), '?wh=9701&ty=SAMPLE_TY_A&q=GR-2026&page=2');

    await screen.findByText('GR-2026-900001');

    const list = requestsTo(requests, LIST_PATH);

    expect(list).toHaveLength(1);
    expect(Object.fromEntries(list[0]?.url.searchParams ?? [])).toEqual({
      warehouseId: '9701',
      receiptTypeCode: 'SAMPLE_TY_A',
      q: 'GR-2026',
      page: '2',
    });
  });

  /* 주소는 손으로 고쳐지는 자리다 — 이상한 값을 그대로 보내면 조회 전체가 실패한다. */
  it('정수가 아닌 조건은 요청에 실리지 않는다', async () => {
    const { requests } = renderScreen(allRoutes(), '?wh=abc&page=0&gr=xyz&q=%20%20');

    await screen.findByText('GR-2026-900001');

    const list = requestsTo(requests, LIST_PATH);

    expect([...(list[0]?.url.searchParams.keys() ?? [])]).toEqual([]);
    expect(requestsTo(requests, DETAIL_PATH)).toHaveLength(0);
  });

  /**
   * **M13** — 입력마다 주소를 갱신하면 글자마다 뒤로가기 기록이 쌓이고, 화면이 조회 조건과
   * 입력을 같은 통로로 다루게 된다.
   */
  it('조건을 치는 동안에는 주소가 바뀌지 않는다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await user.type(screen.getByLabelText(t.fields.q), 'GR-2026');

    expect(currentLocation()).toBe(ROUTE);
    expect(requestsTo(requests, LIST_PATH)).toHaveLength(1);
  });

  /**
   * **M03** — 조건과 쪽을 따로 갱신하면 뒤로가기 기록이 두 칸 늘어 사용자가 뒤로 눌렀는데
   * 같은 자리로 돌아온 것처럼 보인다.
   */
  it('조작 한 번에 주소 갱신도 한 번이다', async () => {
    const { user } = renderScreen(allRoutes(), '?page=2');

    await screen.findByText('GR-2026-900001');
    await user.type(screen.getByLabelText(t.fields.q), 'GR');
    await search(user);

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?q=GR`);
    });

    await user.click(screen.getByRole('button', { name: '뒤로' }));

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?page=2`);
    });
  });
});

describe('SupplierReturnScreen — 수명 표', () => {
  /** **M05** — `page`·`gr`를 남기면 좁아진 결과에 없는 전표를 가리킨 채 주소만 남는다. */
  it('조건을 바꾸면 첫 쪽으로 돌아가고 고른 전표가 풀린다', async () => {
    const { user } = renderScreen(allRoutes(), '?page=2&gr=9001');

    /* 고른 전표는 목록 행과 제목줄 둘에서 보인다 — 한 곳만 집으면 집기가 실패한다. */
    await screen.findAllByText('GR-2026-900001');
    await user.type(screen.getByLabelText(t.fields.q), 'GR');
    await search(user);

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?q=GR`);
    });
  });

  it('초기화가 조건·쪽·고른 전표를 함께 비운다', async () => {
    const { user } = renderScreen(allRoutes(), '?q=GR&page=2&gr=9001');

    await screen.findAllByText('GR-2026-900001');
    await user.click(screen.getByRole('button', { name: messages.common.reset }));

    await waitFor(() => {
      expect(currentLocation()).toBe(ROUTE);
    });
  });

  /** **M06** — 쪽을 옮기면 보이는 행이 통째로 바뀐다. 고른 전표가 남으면 화면과 어긋난다. */
  it('쪽을 옮기면 고른 전표가 풀린다', async () => {
    const { user } = renderScreen(
      allRoutes([listRoute(goodsReceiptFixtures, { total: 120 })]),
      '?gr=9001',
    );

    await screen.findAllByText('GR-2026-900001');
    await user.click(screen.getByRole('button', { name: t.actions.nextPage }));

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?page=2`);
    });
  });

  /** 고르고 푸는 것은 **보이는 행을 바꾸지 않는다** — 3쪽에서 하나 골랐다고 1쪽으로 튀면 안 된다. */
  it('전표를 골라도 조건과 쪽은 그대로다', async () => {
    const { user } = renderScreen(
      allRoutes([listRoute(goodsReceiptFixtures, { page: 2, total: 120 })]),
      '?q=GR&page=2',
    );

    await screen.findByText('GR-2026-900001');
    await selectReceipt(user, 'GR-2026-900001');

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?q=GR&page=2&gr=9001`);
    });
  });

  it('고른 전표를 다시 누르면 풀린다', async () => {
    const { user } = renderScreen(allRoutes(), '?gr=9001');

    await screen.findAllByText(ITEM_CODE);
    await user.click(screen.getByRole('button', { name: t.actions.deselectRow('GR-2026-900001') }));

    await waitFor(() => {
      expect(currentLocation()).toBe(ROUTE);
    });
  });

  /**
   * **M12** — 되돌림이 목록 응답에 반응하면 사용자가 조건을 치는 도중에 값이 사라진다(#43).
   * 목록을 **실제로 다시 받은 뒤**에도 치던 값이 남아 있어야 한다.
   */
  it('목록이 다시 도착해도 치던 조건이 사라지지 않는다', async () => {
    const { user } = renderScreen(allRoutes([changingListRoute()]));

    await screen.findByText('GR-2026-900001');
    await user.type(screen.getByLabelText(t.fields.q), 'GR-2026');

    await refresh(user);

    await waitFor(() => {
      expect(screen.getByText(messages.screenPatterns.pageNav.total(5))).toBeInTheDocument();
    });

    expect(screen.getByLabelText(t.fields.q)).toHaveValue('GR-2026');
  });
});

describe('SupplierReturnScreen — 전표를 고른 뒤', () => {
  it('상세를 1회 부르고 그 응답의 라인을 그린다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await selectReceipt(user, 'GR-2026-900001');
    await screen.findAllByText(ITEM_CODE);

    expect(requestsTo(requests, DETAIL_PATH)).toHaveLength(1);
    expect(within(lineTable()).getAllByRole('row')).toHaveLength(
      goodsReceiptLineFixtures.length + 1,
    );
  });

  /**
   * **M17** — 계약에 라인 전용 경로가 있으나 상세가 라인을 함께 준다. 부르면 같은 값을
   * 한 번 더 받는다. **경로 전체를 세어** 잘못된 경로로 나간 요청도 잡는다.
   */
  it('라인 전용 경로를 부르지 않는다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await selectReceipt(user, 'GR-2026-900001');
    await screen.findAllByText(ITEM_CODE);

    expect(requestsTo(requests, LINES_PATH)).toHaveLength(0);
    /* 짝 방향 — 그 경로에만 있는 수량이 화면 어디에도 없다. */
    expect(screen.getByRole('region', { name: t.panes.lines }).textContent ?? '').not.toContain(
      String(LINES_PATH_MARKER_QTY),
    );
  });

  it('제목줄이 상세 응답의 값을 낸다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await selectReceipt(user, 'GR-2026-900001');

    const summary = await screen.findByRole('group', { name: t.summary.label });

    expect(summary).toHaveTextContent('GR-2026-900001');
    expect(summary).toHaveTextContent(WAREHOUSE_LABEL);
  });

  /** 위치는 **그 전표의 창고**로 조회한다 — 계약이 창고를 필수 조건으로 둔다. */
  it('위치를 그 전표의 창고로 조회한다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await selectReceipt(user, 'GR-2026-900001');
    await screen.findByText(LOCATION_LABEL);

    const locations = requestsTo(requests, LOCATIONS_PATH);

    expect(locations).toHaveLength(1);
    expect(locations[0]?.url.searchParams.get('warehouseId')).toBe('9701');
  });

  /** LOT은 **품목마다 한 번**이다 — 같은 품목의 줄이 둘이어도 요청은 하나다. */
  it('자재 LOT을 품목마다 한 번씩 부른다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await selectReceipt(user, 'GR-2026-900001');
    await screen.findByText('LOT-2026-900010');

    const lots = requestsTo(requests, LOTS_PATH);

    expect(lots).toHaveLength(2);
    expect(lots.map((request) => request.url.searchParams.get('itemId')).sort()).toEqual([
      '9301',
      '9302',
    ]);
    expect(lots[0]?.url.searchParams.get('size')).toBe(String(LOT_PAGE_SIZE));
  });

  /**
   * **미사용 값을 빼지 않고 받는다.** 빼면 그 값을 참조하는 과거 입고의 이름이 빈 채로
   * 남아 **정상 값이 「알 수 없음」으로 보인다**(#47 계열). 자재 LOT에는 사용 여부 조건
   * 자체가 없어 이 조건이 붙지 않는다.
   */
  it('참조 조회가 미사용까지 받는다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await selectReceipt(user, 'GR-2026-900001');
    await screen.findByText(LOCATION_LABEL);

    /* 품목은 목록을 부르지 않으므로 이 축에 들지 않는다 — 상세는 사용 여부로 거르지 않는다. */
    for (const path of [WAREHOUSES_PATH, UOMS_PATH, LOCATIONS_PATH]) {
      const sent = requestsTo(requests, path);

      expect(sent).toHaveLength(1);
      expect(sent[0]?.url.searchParams.get('includeInactive')).toBe('true');
    }

    /* 자재 LOT에는 사용 여부가 없다 — 없는 조건을 지어내 싣지 않는다. */
    expect(requestsTo(requests, LOTS_PATH)[0]?.url.searchParams.has('includeInactive')).toBe(false);
  });

  /**
   * **미사용 창고를 선택지에서 빼지 않고 표식만 붙인다** — 빼면 그 창고로 들어온 과거 입고를
   * 조건으로 찾을 방법이 사라진다. 표식이 없으면 사용자가 지금 쓰는 창고와 구분하지 못한다.
   */
  it('미사용 창고를 선택지에 남기고 표식을 붙인다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await user.click(screen.getByLabelText(t.fields.warehouse));

    expect(
      screen.getByText(`SAMPLE-WH-02 · 합성 창고 나${t.values.inactiveSuffix}`),
    ).toBeInTheDocument();
    /* 짝 방향 — 쓰는 창고에는 표식이 붙지 않는다(목록 칸과 선택지 둘에서 보인다). */
    expect(screen.getAllByText(WAREHOUSE_LABEL).length).toBeGreaterThan(0);
    expect(
      screen.queryByText(`${WAREHOUSE_LABEL}${t.values.inactiveSuffix}`),
    ).not.toBeInTheDocument();
  });

  /** **M14** — 보류 중인 LOT에 표식이 붙고 푸는 수단이 화면 어디에도 없다(착수 이슈 §6). */
  it('보류 중인 LOT에 표식이 붙고 푸는 수단이 없다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await selectReceipt(user, 'GR-2026-900001');

    expect(await screen.findByText(t.values.lotHeld)).toBeInTheDocument();
    expect(screen.getByText(t.notes.lotHold)).toBeInTheDocument();

    for (const button of screen.getAllByRole('button')) {
      expect(button.textContent ?? '').not.toContain('보류 해제');
    }
  });

  /**
   * 계약이 보류 여부를 **선택 필드**로 두었다(실측) — 키가 아예 오지 않는 갈래가 실재한다.
   * **없는 것을 보류로 읽으면 보류가 아닌 LOT에 표식이 붙는다** — 그쪽이 더 나쁜 거짓말이다.
   */
  it('보류 여부가 오지 않으면 표식을 내지 않는다', async () => {
    const { user } = renderScreen(
      allRoutes([
        {
          match: (request) => isGet(request, LOTS_PATH),
          respond: (request) => {
            const itemId = new URL(request.url).searchParams.get('itemId');

            return jsonResponse(
              listBody(
                lotFixtures
                  .filter((lot) => String(lot.itemId) === itemId)
                  .map(({ held: _held, ...rest }) => rest),
              ),
            );
          },
        },
      ]),
    );

    await screen.findByText('GR-2026-900001');
    await selectReceipt(user, 'GR-2026-900001');

    /* 짝 방향 — LOT 이름은 실제로 풀렸다(아무것도 안 그려서 통과한 것이 아니다). */
    expect(await screen.findByText('LOT-2026-900011')).toBeInTheDocument();
    expect(screen.queryByText(t.values.lotHeld)).not.toBeInTheDocument();
    expect(screen.queryByText(t.notes.lotHold)).not.toBeInTheDocument();
  });

  /** **M10 · 짝 방향 단언** — 이름이 실제로 보이고, 두 구획 어디에도 번호가 없다(#44). */
  it('두 구획 어디에도 내부 번호가 없다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await selectReceipt(user, 'GR-2026-900001');

    await screen.findAllByText(ITEM_CODE);

    expect(screen.getAllByText(WAREHOUSE_LABEL).length).toBeGreaterThan(0);
    expect(screen.getByText(t.lineTable.receiptQtyPair(100, UOM_LABEL))).toBeInTheDocument();
    expectNoInternalIds();
  });

  /**
   * **M09 · #47** — 본 자료가 참조보다 먼저 오면 정상 값이 「알 수 없음」으로 보이는데,
   * 그 문구는 *값이 잘못됐다*는 뜻이라 사용자가 반대로 읽는다.
   */
  it('참조가 아직 오지 않은 동안 알 수 없음으로 내지 않는다', async () => {
    const { release } = renderScreen(allRoutes(), '?gr=9001', '', ITEM_PATHS);

    await waitFor(() => {
      /* 품목 칸 셋이 전부 「불러오는 중」이다 — 「알 수 없음」이 아니다. */
      expect(screen.getAllByText(t.values.referenceLoading)).toHaveLength(
        goodsReceiptLineFixtures.length,
      );
    });

    release();

    expect(await screen.findAllByText(ITEM_CODE)).toHaveLength(2);
  });

  /**
   * **없는 품목(404)과 못 받은 품목은 다르다.** 404는 다시 불러도 같은 답이라
   * 「다시 시도」를 세우면 눌러도 영영 풀리지 않는다 — 그 줄만 「알 수 없음」으로 둔다.
   */
  it('없는 품목은 실패가 아니라 알 수 없음이고 복구 수단을 세우지 않는다', async () => {
    const { user } = renderScreen(
      allRoutes([
        {
          match: (request: Request) => isGet(request, itemPath(9302)),
          respond: () => jsonResponse({ message: '' }, { status: 404 }),
        },
      ]),
    );

    await screen.findByText('GR-2026-900001');
    await selectReceipt(user, 'GR-2026-900001');

    await waitFor(() => {
      expect(screen.getAllByText(ITEM_CODE).length).toBeGreaterThan(0);
    });

    /* 그 줄의 이름만 사라진다 — 다른 줄의 이름은 그대로다. */
    expect(screen.queryByText(ITEM_CODE_B)).not.toBeInTheDocument();
    expect(screen.getAllByText(t.values.unknown).length).toBeGreaterThan(0);
    /* 404는 다시 불러도 같은 답이라 복구 수단을 세우지 않는다. */
    expect(screen.queryByText(t.reasons.lineReferencesFailed)).not.toBeInTheDocument();
    expectNoInternalIds();
  });

  /** **M11 · 조용한 잘림 방지** — 잘린 목록으로 이름을 풀면 정상 값이 잘못된 값으로 보인다. */
  it('참조 목록이 잘려도 조건 줄에 안내문을 달지 않는다', async () => {
    const { user } = renderScreen(
      allRoutes([
        lotsRoute({ total: 99 }),
        lookupRoute(WAREHOUSES_PATH, warehouseFixtures, { total: 99 }),
      ]),
    );

    await screen.findByText('GR-2026-900001');

    expect(screen.queryByText(t.filters.lookupTruncated)).not.toBeInTheDocument();

    await selectReceipt(user, 'GR-2026-900001');

    expect(await screen.findByText(t.reasons.lineReferencesTruncated)).toBeInTheDocument();
  });

  /**
   * **짝 방향** — 잘림을 한 방향으로만 재면 「늘 잘렸다」로 굳어져도 아무도 울지 않는다.
   * 그러면 정상 목록에도 「일부만 왔습니다 … 없어진 것이 아닙니다」가 서서 **화면이 늘
   * 거짓말을 한다.** 잘림을 계산하는 자리는 부등호 한 칸이라 이 방향이 없으면 무방비다.
   */
  it('잘리지 않았으면 그 안내를 내지 않는다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');

    /* 짝 방향의 짝 — 이름은 실제로 풀렸다(아무것도 안 그려서 통과한 것이 아니다). */
    expect(screen.getAllByText(WAREHOUSE_LABEL).length).toBeGreaterThan(0);
    expect(screen.queryByText(t.filters.lookupTruncated)).not.toBeInTheDocument();

    await selectReceipt(user, 'GR-2026-900001');
    await screen.findAllByText(ITEM_CODE);

    expect(screen.queryByText(t.reasons.lineReferencesTruncated)).not.toBeInTheDocument();
  });

  /**
   * **부분 실패는 실패다.** 품목마다 한 번씩 부르므로 둘 중 하나만 실패하는 것이 정상
   * 갈래인데, 집계가 「전부 실패해야 실패」로 굳으면 실패한 품목의 LOT이 **「알 수 없음」**으로
   * 찍힌다 — 이 화면이 그 문구를 *값이 잘못됐다는 신호*로 정의해 두었으므로 **#47 재생산**이다.
   * 소비자(가드·표시)는 촘촘한데 **생산자(집계)를 지나가는 단언**이 없던 자리다.
   */
  it('품목 하나만 LOT 조회에 실패해도 실패로 낸다', async () => {
    const { user } = renderScreen(allRoutes([partialFailingLotsRoute('9302')]));

    await screen.findByText('GR-2026-900001');
    await selectReceipt(user, 'GR-2026-900001');

    expect(await screen.findByText(t.reasons.lineReferencesFailed)).toBeInTheDocument();
    /* LOT 칸은 「알 수 없음」이 아니라 「이름 불러오기 실패」다. */
    expect(screen.getAllByText(t.values.referenceFailed)).toHaveLength(
      goodsReceiptLineFixtures.length,
    );
    /* 실패 상태에서는 보류 표식도 내지 않는다 — 부분 자료로 단정하지 않는다. */
    expect(screen.queryByText(t.values.lotHeld)).not.toBeInTheDocument();
  });

  /**
   * **위 구획의 #47 자리.** 목록 응답이 창고 응답보다 먼저 오는 것은 흔한 순서이고, 그때
   * 미도착이 「알 수 없음」으로 뭉개지면 **첫 진입에 사용자가 가장 먼저 보는 칸**이 전부
   * 잘못된 값이라는 신호가 된다. 아래 구획(품목)은 재고 있었으나 위 구획만 비어 있었다.
   */
  it('창고 이름이 아직 오지 않은 동안 알 수 없음으로 내지 않는다', async () => {
    const { release } = renderScreen(allRoutes(), '', '', [WAREHOUSES_PATH]);

    await waitFor(() => {
      expect(screen.getAllByText(t.values.referenceLoading)).toHaveLength(
        goodsReceiptFixtures.length,
      );
    });

    expect(screen.queryByText(t.values.unknown)).not.toBeInTheDocument();

    release();

    /* 짝 방향 — 도착하면 실제로 이름이 풀린다. */
    expect(await screen.findAllByText(WAREHOUSE_LABEL)).toHaveLength(1);
  });
});

describe('SupplierReturnScreen — 다시 조회', () => {
  /**
   * **M15** — 목록만 다시 부르면 **갱신된 값과 갱신되지 않은 값이 한 화면에 섞인다**
   * (W-01-07의 Major 지적).
   */
  it('목록과 상세를 함께 부른다', async () => {
    const { requests, user } = renderScreen(
      allRoutes([changingListRoute(), changingDetailRoute()]),
    );

    await screen.findByText('GR-2026-900001');
    await selectReceipt(user, 'GR-2026-900001');
    await screen.findByText('SAMPLE_GR_STATUS_CALL_1');

    await refresh(user);

    /* 값이 실제로 갱신됐는지까지 본다 — 요청 수만 세면 응답을 버리는 결함을 놓친다. */
    expect(await screen.findByText('SAMPLE_GR_STATUS_CALL_2')).toBeInTheDocument();
    expect(requestsTo(requests, LIST_PATH)).toHaveLength(2);
    expect(requestsTo(requests, DETAIL_PATH)).toHaveLength(2);
  });

  /**
   * **보유 수량도 함께 부른다.** 앞 잣대가 든 피해(「다른 사람이 먼저 반품한다」)로 바뀌는 것은
   * 줄 집합만이 아니라 **그 LOT에 남은 양**이고, **성공한 잔액을 다시 부를 길은 이 버튼뿐이다**
   * (표 아래 「다시 시도」는 조회가 실패했을 때만 그려진다).
   *
   * 낡은 상한은 「보유 수량 …보다 많이 되돌려 보낼 수 없습니다」라는 **사실이 아닌 문장으로
   * 정당한 반품을 막는다** — 승인 13-6이 물리친 바로 그 형태다.
   */
  it('잔액도 함께 부르고 보유 수량이 실제로 갱신된다', async () => {
    const { requests, user } = renderScreen(allRoutes([changingBalancesRoute()]));

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);
    await screen.findAllByText(t.lineTable.onHandQtyPair(ON_HAND_9601, UOM_LABEL));

    /* 라인이 가리키는 품목이 둘이라 한 벌이 2건이다. */
    expect(requestsTo(requests, BALANCES_PATH)).toHaveLength(2);

    await refresh(user);

    /* 한 벌이 더 나간다 — 더도 덜도 아니다(다시 부르기가 폭주하지 않는다). */
    await waitFor(() => {
      expect(requestsTo(requests, BALANCES_PATH)).toHaveLength(4);
    });

    /* 값이 실제로 갱신됐는지까지 본다 — 요청 수만 세면 응답을 버리는 결함을 놓친다. */
    await screen.findAllByText(t.lineTable.onHandQtyPair(ON_HAND_9601 - 10, UOM_LABEL));
    expect(
      screen.queryByText(t.lineTable.onHandQtyPair(ON_HAND_9601, UOM_LABEL)),
    ).not.toBeInTheDocument();
  });

  /** 고르지 않았으면 상세 조회가 성립하지 않는다 — 부르면 없는 전표의 경로로 요청이 나간다. */
  it('고르지 않았으면 상세도 잔액도 부르지 않는다', async () => {
    const { requests, user } = renderScreen(allRoutes([changingListRoute()]));

    await screen.findByText('GR-2026-900001');
    await refresh(user);

    await waitFor(() => {
      expect(requestsTo(requests, LIST_PATH)).toHaveLength(2);
    });

    expect(requestsTo(requests, DETAIL_PATH)).toHaveLength(0);
    /* 잔액에는 가드가 없다 — 만들어진 조회가 0건이라 **자료 구조가** 이것을 지킨다. */
    expect(requestsTo(requests, BALANCES_PATH)).toHaveLength(0);
  });

  /**
   * 앞 단언은 **상세 경로 하나만** 센다 — 대체값을 단 경로(`…/0`)로 나가면 목록 계수에도
   * 상세 계수에도 걸리지 않는다. 확립 규칙 「요청 계수는 경로 전체를 센다」를 **판정에도**
   * 적용해, 이 화면이 부를 수 있는 경로 **집합 밖**으로 나간 요청을 잡는다.
   */
  it('고르지 않은 채 다시 조회해도 예상 밖 경로로 요청이 나가지 않는다', async () => {
    const { requests, user } = renderScreen(allRoutes([changingListRoute()]));

    await screen.findByText('GR-2026-900001');
    await refresh(user);

    await waitFor(() => {
      expect(requestsTo(requests, LIST_PATH)).toHaveLength(2);
    });

    expectNoUnknownPath(requests);
    /* 짝 방향 — 읽기는 실제로 나갔다(아무 요청도 없어서 통과한 것이 아니다). */
    expect(requests.length).toBeGreaterThan(1);
  });

  /**
   * 요청이 나가지 않는 것만으로는 모자란다. 성립하지 않는 조회를 **불러 두면** 그 쿼리가
   * 실패로 앉고, 지금은 아래 구획이 그 실패보다 「아직 고르지 않았다」를 먼저 보아 눈에
   * 띄지 않는다 — 갈래 차례가 한 번만 바뀌면 **고르지도 않았는데 실패 배너가 서는** 화면이 된다.
   */
  it('고르지 않은 채 다시 조회해도 쓸모없는 실패를 만들지 않는다', async () => {
    const { queryClient, requests, user } = renderScreen(allRoutes([changingListRoute()]));

    await screen.findByText('GR-2026-900001');
    await refresh(user);

    await waitFor(() => {
      expect(requestsTo(requests, LIST_PATH)).toHaveLength(2);
    });

    expectNoFailedQuery(queryClient);
  });

  /** 「다시 조회」는 값을 버리려고 누르는 것이 아니다 — 조건·쪽·선택을 하나도 바꾸지 않는다. */
  it('조건·쪽·고른 전표를 바꾸지 않는다', async () => {
    const { user } = renderScreen(allRoutes([changingListRoute()]), '?q=GR&page=2&gr=9001');

    await screen.findAllByText(ITEM_CODE);
    await refresh(user);

    expect(currentLocation()).toBe(`${ROUTE}?q=GR&page=2&gr=9001`);
  });
});

describe('SupplierReturnScreen — 없는 전표', () => {
  /**
   * **M19** — 정리를 클릭 핸들러에 두면 뒤로가기·앞으로가기·주소 직접 편집이 통째로 샌다.
   * 여기서는 **주소에 실려 들어온** 번호라 클릭 핸들러가 아예 지나가지 않는다.
   */
  it('상세가 404면 고른 번호를 주소에서 정리하고 사유를 밝힌다', async () => {
    renderScreen(allRoutes(), '?gr=9003');

    expect(await screen.findByText(t.empty.notFoundTitle)).toBeInTheDocument();

    await waitFor(() => {
      expect(currentLocation()).toBe(ROUTE);
    });
  });

  /** 주소를 바꿔 들어온 경우도 같은 경로다 — 화면의 핸들러를 거치지 않는다. */
  it('주소로 없는 번호를 넣어도 정리된다', async () => {
    const { user } = renderScreen(allRoutes(), '', 'gr=9003');

    await screen.findByText('GR-2026-900001');
    await user.click(screen.getByRole('button', { name: '주소 이동' }));

    expect(await screen.findByText(t.empty.notFoundTitle)).toBeInTheDocument();

    await waitFor(() => {
      expect(currentLocation()).toBe(ROUTE);
    });
  });

  /**
   * 주소에서 번호를 지우고 나면 「아직 고르지 않았다」와 글자가 같아진다 —
   * 사용자가 자기가 무엇을 눌렀는지 되짚을 수 없으므로 안내를 붙들고 있는다.
   */
  it('다시 고르면 그 안내를 거둔다', async () => {
    const { user } = renderScreen(allRoutes(), '?gr=9003');

    expect(await screen.findByText(t.empty.notFoundTitle)).toBeInTheDocument();

    await selectReceipt(user, 'GR-2026-900001');

    await waitFor(() => {
      expect(screen.queryByText(t.empty.notFoundTitle)).not.toBeInTheDocument();
    });
  });

  /**
   * 앞 단언은 **버튼 클릭**으로만 다시 고른다 — 그 길은 클릭 핸들러가 안내를 거두므로
   * effect가 없어도 지나간다. effect가 **유일한 방어**인 것은 주소 경로(뒤로가기·앞으로가기·
   * 주소 직접 편집)뿐이고, 거기서 안내가 남으면 **유효한 전표의 제목줄과 라인 표가 통째로
   * 가려진다** — 화면이 있는 것을 없다고 말하게 된다(W-01-10 R-1이 지목한 형태).
   */
  it('주소로 유효한 번호를 넣어도 그 안내를 거둔다', async () => {
    const { user } = renderScreen(allRoutes(), '?gr=9003', 'gr=9001');

    expect(await screen.findByText(t.empty.notFoundTitle)).toBeInTheDocument();

    await waitFor(() => {
      expect(currentLocation()).toBe(ROUTE);
    });

    await user.click(screen.getByRole('button', { name: '주소 이동' }));

    /* 짝 방향 — 안내가 사라질 뿐 아니라 고른 전표가 실제로 열린다. */
    expect(await screen.findByRole('group', { name: t.summary.label })).toBeInTheDocument();
    expect(screen.queryByText(t.empty.notFoundTitle)).not.toBeInTheDocument();
  });

  /**
   * **수명 표 1~3행의 「404 안내」 열(비운다).** 앞의 두 단언은 전표를 **다시 고르는** 길만
   * 재는데, 그 길은 클릭 핸들러와 effect가 이중으로 덮고 있다. 「404 안내를 비운다」를
   * 실제로 지키는 자리는 **조건 변경·초기화·쪽 이동이 함께 지나는 `applyQuery` 하나**이고
   * 그 하나가 무방비였다 — 무너지면 새 결과가 위에 멀쩡히 그려지는데 아래에는 「찾을 수
   * 없습니다」가 계속 서 있다.
   *
   * (같은 형태가 W-01-04 PR #61에서 지적되고 고쳐진 적이 있다 — 재발 자리다.)
   */
  it('새로 조회하면 404 안내를 거둔다', async () => {
    const { user } = renderScreen(allRoutes(), '?gr=9003');

    expect(await screen.findByText(t.empty.notFoundTitle)).toBeInTheDocument();

    await waitFor(() => {
      expect(currentLocation()).toBe(ROUTE);
    });

    await user.type(screen.getByLabelText(t.fields.q), 'GR');
    await search(user);

    /* 안내가 사라지고 「아직 고르지 않았다」로 돌아온다 — 초기화·쪽 이동도 같은 자리를 지난다. */
    expect(await screen.findByText(t.empty.noSelectionTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.empty.notFoundTitle)).not.toBeInTheDocument();
  });

  /**
   * **정리가 뒤로가기 기록을 늘리지 않는다.** 늘리면 뒤로 눌렀을 때 없는 전표를 가리키는
   * 주소로 되돌아가 같은 정리가 되풀이되고, 사용자는 **앞 화면으로 빠져나갈 수 없다.**
   */
  it('404 정리가 뒤로가기 기록을 늘리지 않는다', async () => {
    const { user } = renderScreen(allRoutes(), '?q=GR', 'gr=9003');

    await screen.findByText('GR-2026-900001');
    await user.click(screen.getByRole('button', { name: '주소 이동' }));

    expect(await screen.findByText(t.empty.notFoundTitle)).toBeInTheDocument();

    await waitFor(() => {
      expect(currentLocation()).toBe(ROUTE);
    });

    await user.click(screen.getByRole('button', { name: '뒤로' }));

    /* 한 칸 뒤로 가면 **없는 전표 주소가 아니라** 그 앞의 조회 상태로 돌아간다. */
    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?q=GR`);
    });
  });

  /** 404가 아닌 실패는 다시 시도로 풀릴 수 있다 — 배너와 복구 경로를 함께 낸다. */
  it('404가 아닌 상세 실패는 배너와 다시 시도로 낸다', async () => {
    const { requests, user } = renderScreen(
      [
        failingDetailRoute(),
        listRoute(),
        otherDetailRoute(),
        missingDetailRoute(),
        linesPathRoute(),
        partnersRoute(),
        postRoute(),
        ...lookupRoutes(),
      ],
      '?gr=9001',
    );

    expect(await screen.findByText(messages.httpError.loadTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.empty.notFoundTitle)).not.toBeInTheDocument();
    expect(currentLocation()).toBe(`${ROUTE}?gr=9001`);

    await user.click(
      within(screen.getByRole('region', { name: t.panes.lines })).getByRole('button', {
        name: messages.common.retry,
      }),
    );

    await waitFor(() => {
      expect(requestsTo(requests, DETAIL_PATH).length).toBeGreaterThan(1);
    });
  });
});

describe('SupplierReturnScreen — 빈 상태 네 갈래', () => {
  it('목록에 결과가 없으면 그 사실을 낸다', async () => {
    renderScreen(allRoutes([listRoute([])]));

    expect(await screen.findByText(t.empty.noResultTitle)).toBeInTheDocument();
  });

  it('쪽 밖이면 첫 쪽으로 가는 길을 낸다', async () => {
    const { user } = renderScreen(allRoutes([listRoute([], { page: 9, total: 120 })]), '?page=9');

    expect(await screen.findByText(t.empty.beyondLastTitle)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.actions.goFirstPage }));

    await waitFor(() => {
      expect(currentLocation()).toBe(ROUTE);
    });
  });

  it('전표를 고르기 전에는 아래 구획이 그 사실을 낸다', async () => {
    renderScreen(allRoutes());

    expect(await screen.findByText(t.empty.noSelectionTitle)).toBeInTheDocument();
  });

  it('그 전표에 라인이 없으면 표의 빈 상태가 맡는다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900002');
    await selectReceipt(user, 'GR-2026-900002');

    /* **M18** — 빈 상태가 표 **안에** 있어야 `Table.empty`가 닿을 수 있는 가지다. */
    expect(await screen.findByText(t.empty.noLinesTitle)).toBeInTheDocument();
    expect(within(lineTable()).getByText(t.empty.noLinesTitle)).toBeInTheDocument();
  });
});

describe('SupplierReturnScreen — 조회 실패', () => {
  /** **M07** — 실패를 「없습니다」로 내면 사용자가 자료가 없는 줄 알고 조건을 넓힌다. */
  it('목록 조회 실패는 배너로 내고 빈 상태 문구를 함께 내지 않는다', async () => {
    renderScreen(allRoutes([failingListRoute(500)]));

    expect(await screen.findByText(messages.httpError.loadTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.empty.noResultTitle)).not.toBeInTheDocument();
    expect(screen.queryByText(t.empty.beyondLastTitle)).not.toBeInTheDocument();
  });

  /** 조건 줄은 감추지 않는다 — 조건을 고칠 수단이 사라지면 안 된다. */
  it('실패해도 조건 줄은 남는다', async () => {
    renderScreen(allRoutes([failingListRoute(500)]));

    await screen.findByText(messages.httpError.loadTitle);

    expect(screen.getByLabelText(t.fields.q)).toBeInTheDocument();
  });

  /** **M08** — 버튼만 두고 다시 부르지 않으면 사용자가 눌러도 아무 일이 없다. */
  it('「다시 시도」가 그 경로를 실제로 다시 부른다', async () => {
    const { requests, user } = renderScreen(allRoutes([failingListRoute(500)]));

    await screen.findByText(messages.httpError.loadTitle);

    const before = requestsTo(requests, LIST_PATH).length;

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    await waitFor(() => {
      expect(requestsTo(requests, LIST_PATH).length).toBeGreaterThan(before);
    });
  });

  it('참조 실패에는 사유와 복구 경로가 붙는다', async () => {
    renderScreen(allRoutes([failingLookupRoute(WAREHOUSES_PATH)]));

    await screen.findByText('GR-2026-900001');

    expect(screen.getByText(t.reasons.referencesFailed)).toBeInTheDocument();
    expect(screen.getAllByText(t.values.referenceFailed).length).toBe(goodsReceiptFixtures.length);
  });
});

describe('SupplierReturnScreen — 값 목록이 확정되지 않은 코드', () => {
  /** **C16** — 값을 지어내면 서버가 모르는 코드가 조건에 실려 결과가 늘 비어 보인다. */
  it('입고 유형·상태 선택지가 비어도 칸 아래 안내문은 없다', async () => {
    renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');

    expect(screen.getByLabelText(t.fields.receiptType)).toHaveTextContent(
      messages.pendingCode.placeholder,
    );
    expect(screen.getByLabelText(t.fields.status)).toHaveTextContent(
      messages.pendingCode.placeholder,
    );
    expect(screen.queryByText(messages.pendingCode.note)).not.toBeInTheDocument();
  });
});

describe('SupplierReturnScreen — 보유 수량 조회', () => {
  /**
   * **C20** — 다섯 조건이 전부 실려야 한다. `includeZero`를 빼면 보유가 0인 LOT이 아예 오지
   * 않아 「0이라 없다」와 「잘려서 없다」가 뭉개지고, 화면이 그 줄을 막지 않게 된다(M26).
   */
  it('창고·품목·묶는 축·0 포함·쪽 크기를 함께 싣는다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    const balances = requestsTo(requests, BALANCES_PATH);

    expect(balances.length).toBeGreaterThan(0);
    expect(Object.fromEntries(balances[0]?.url.searchParams ?? [])).toEqual({
      warehouseId: '9701',
      itemId: '9301',
      groupBy: 'LOCATION',
      includeZero: 'true',
      size: String(BALANCE_PAGE_SIZE),
    });
  });

  /** 번호 여러 개를 한 번에 받는 조건이 계약에 없다 — **품목마다 한 번**이고 중복은 없앤다. */
  it('품목마다 한 번씩 부르고 같은 품목은 한 번만 부른다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    await waitFor(() => {
      expect(
        screen.getAllByText(t.lineTable.onHandQtyPair(ON_HAND_9601, UOM_LABEL)).length,
      ).toBeGreaterThan(0);
    });

    expect(
      requestsTo(requests, BALANCES_PATH)
        .map((request) => request.url.searchParams.get('itemId'))
        .sort(),
    ).toEqual(['9301', '9302']);
  });

  /**
   * **`03_verification_t1_r2.md` 관찰 2** — 「전표를 고른 뒤」 갈래에도 경로 전체를 센다.
   * 스텁 경로가 늘어난 지금은 「스텁이 없어 하네스가 던진다」에만 기댈 수 없다.
   */
  it('전표를 고른 뒤에도 예상 밖 경로로 요청이 나가지 않는다', async () => {
    const { requests, queryClient, user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    expectNoUnknownPath(requests);
    expectNoFailedQuery(queryClient);
  });

  /**
   * **미도착을 「확인하지 못함」으로 말하지 않는다**(#47의 갈래 · PR ① R-5와 같은 형태).
   *
   * 훅의 `isLoading` 배선이 끊기면 잔액이 오는 중인 줄이 **상한을 못 구한 줄**로 찍히고,
   * 「막지 않습니다」 안내까지 함께 선다 — 사용자는 화면이 재어 주지 못한다고 읽는데 사실은
   * 오는 중이다. 부품에 값을 넣어 재는 테스트는 이 **계산**을 지나가지 않는다.
   */
  it('잔액이 아직 오지 않은 동안 확인하지 못함으로 내지 않는다', async () => {
    const { release, user } = renderScreen(allRoutes(), '', '', [BALANCES_PATH]);

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    expect(screen.getAllByText(t.values.onHandLoading).length).toBe(
      goodsReceiptLineFixtures.length,
    );
    expect(screen.queryByText(t.values.onHandUnknown)).not.toBeInTheDocument();
    expect(screen.queryByText(t.reasons.onHandUnknownNote)).not.toBeInTheDocument();

    release();

    /* 짝 방향 — 도착하면 실제로 수량이 선다(늘 「불러오는 중」이라 통과한 것이 아니다). */
    await waitFor(() => {
      expect(
        screen.getAllByText(t.lineTable.onHandQtyPair(ON_HAND_9601, UOM_LABEL)).length,
      ).toBeGreaterThan(0);
    });
  });

  /** **M23** — 못 구한 상한을 0이나 무제한으로 읽으면 막거나 다 통과한다. */
  it('그 LOT의 잔액이 없는 줄은 확인하지 못함으로 낸다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    await screen.findByText(t.values.onHandUnknown);
    expect(screen.getByText(t.reasons.onHandUnknownNote)).toBeInTheDocument();
  });

  /** 같은 LOT이 소유 구분으로 갈려 와도 **더한 값**이 상한이다(80 + 40). */
  it('같은 LOT의 여러 줄을 더해 보인다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    await waitFor(() => {
      expect(
        screen.getAllByText(t.lineTable.onHandQtyPair(ON_HAND_9601, UOM_LABEL)).length,
      ).toBeGreaterThan(0);
    });
  });

  it('잔액 조회가 실패하면 사유와 복구 경로가 붙는다', async () => {
    const { requests, user } = renderScreen(allRoutes([failingBalancesRoute()]));

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    await screen.findByText(t.reasons.balancesFailed);

    const before = requestsTo(requests, BALANCES_PATH).length;

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    await waitFor(() => {
      expect(requestsTo(requests, BALANCES_PATH).length).toBeGreaterThan(before);
    });
  });

  /** 잘림은 실패와 갈린다 — 상한으로 쓰지 않는다는 사실을 밝히고 복구 버튼은 붙이지 않는다. */
  it('잔액 목록이 잘리면 상한으로 쓰지 않는다', async () => {
    const { user } = renderScreen(
      allRoutes([balancesRoute({ total: balanceFixtures.length + 1 })]),
    );

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    await screen.findByText(t.reasons.balancesTruncated);
    expect(screen.getAllByText(t.values.onHandUnknown).length).toBeGreaterThan(0);
  });

  /** 전표를 바꾸면 **그 전표의 창고**로 다시 부른다 — 앞 창고의 잔액이 상한으로 남으면 안 된다. */
  it('다른 전표를 고르면 그 전표의 창고로 다시 부른다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);
    await selectReceipt(user, 'GR-2026-900002');

    await waitFor(() => {
      expect(screen.getByText(t.empty.noLinesTitle)).toBeInTheDocument();
    });

    /* 9002의 라인이 0건이라 부를 품목이 없다 — 앞 전표의 조건으로 다시 나가지도 않는다. */
    expect(
      requestsTo(requests, BALANCES_PATH).every(
        (request) => request.url.searchParams.get('warehouseId') === '9701',
      ),
    ).toBe(true);
  });
});

describe('SupplierReturnScreen — 줄 선택과 반품 수량', () => {
  /** **M22 · 승인 13-7** — 입고 수량으로 채우면 전량 반품이 기본값처럼 보인다. */
  it('반품 수량 칸이 빈 칸으로 시작한다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    expect(qtyBox(1)).toHaveValue('');
    expect(qtyBox(2)).toHaveValue('');
    /* 짝 방향 — 입고 수량은 실제로 그려져 있다(아무것도 안 그려서 통과한 것이 아니다). */
    expect(screen.getByText(t.lineTable.receiptQtyPair(100, UOM_LABEL))).toBeInTheDocument();
  });

  it('줄을 고르고 수량을 치면 요약이 그만큼 늘어난다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    /* 「아직 고른 줄이 없습니다」는 걷었다(사용자 지시 2026-11-27 · #360). */
    expect(screen.queryByText(t.selection.none)).not.toBeInTheDocument();

    await user.click(selectBox(1));
    await user.type(qtyBox(1), '10');

    expect(screen.getByText(t.selection.summary(1, 10, UOM_LABEL))).toBeInTheDocument();
  });

  it('고른 줄을 다시 누르면 풀린다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    await user.click(selectBox(1));
    await user.click(selectBox(1));

    expect(selectBox(1)).not.toBeChecked();
    expect(screen.queryByText(t.selection.summary(1, 10, UOM_LABEL))).not.toBeInTheDocument();
  });

  /** **M21** — 계약이 `exclusiveMinimum: 0`이라 0도 보낼 수 없다. */
  it('수량 0을 인라인 오류로 막는다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    await user.click(selectBox(1));
    await user.type(qtyBox(1), '0');

    expect(screen.getByText(t.errors.qtyNotPositive)).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
  });

  it('숫자가 아닌 글자를 인라인 오류로 막는다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    await user.click(selectBox(1));
    await user.type(qtyBox(1), '열개');

    expect(screen.getByText(t.errors.qtyNotNumber)).toBeInTheDocument();
  });

  /** **M24** — 상한 비교가 없으면 보유보다 많은 수량이 그대로 나간다. */
  it('보유 수량을 넘으면 인라인 오류로 막는다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    await waitFor(() => {
      expect(
        screen.getAllByText(t.lineTable.onHandQtyPair(ON_HAND_9601, UOM_LABEL)).length,
      ).toBeGreaterThan(0);
    });

    await user.click(selectBox(1));
    await user.type(qtyBox(1), '121');

    expect(screen.getByText(t.errors.qtyOverOnHand(ON_HAND_9601))).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
  });

  it('상한과 같은 값은 막지 않는다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    await waitFor(() => {
      expect(
        screen.getAllByText(t.lineTable.onHandQtyPair(ON_HAND_9601, UOM_LABEL)).length,
      ).toBeGreaterThan(0);
    });

    await user.click(selectBox(1));
    await user.type(qtyBox(1), String(ON_HAND_9601));

    expect(screen.queryByText(t.errors.qtyOverOnHand(ON_HAND_9601))).not.toBeInTheDocument();
    expect(screen.getByText(t.selection.summary(1, ON_HAND_9601, UOM_LABEL))).toBeInTheDocument();
  });

  /**
   * **승인 13-6 · C23** — 상한을 확인하지 못한 줄은 **막지 않는다.** 막으면 LOT이 많은
   * 창고에서 정당한 반품이 영영 불가능해진다.
   */
  it('상한을 확인하지 못한 줄은 아무리 큰 수량이어도 막지 않는다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    await screen.findByText(t.values.onHandUnknown);

    await user.click(selectBox(2));
    await user.type(qtyBox(2), '999999');

    for (const reason of [
      t.reasons.selectQtyInvalid,
      t.reasons.selectQtyMissing,
      t.reasons.selectNone,
    ]) {
      expect(screen.queryByText(reason)).not.toBeInTheDocument();
    }
  });

  /** **C25** — 고른 줄만 수량이 필수다. 고르지 않은 줄이 비어 있어도 막히지 않는다. */
  it('고르지 않은 줄의 빈 수량은 막지 않는다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    await user.click(selectBox(1));
    await user.type(qtyBox(1), '10');

    expect(qtyBox(2)).toHaveValue('');
    expect(screen.queryByText(t.reasons.selectQtyMissing)).not.toBeInTheDocument();
  });

  /** **C26 · M29** — 고를 수 없는 줄은 잠기고 사유가 함께 보인다. */
  it('고를 수 없는 줄은 사유와 함께 잠긴다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    expect(selectBox(3)).toBeDisabled();
    expect(qtyBox(3)).toBeDisabled();
    /* 잠긴 줄이 **체크된 채로** 보이면 화면이 요약과 어긋난 두 말을 한다. */
    expect(selectBox(3)).not.toBeChecked();
    expect(screen.getByText(t.reasons.lineQtyNotPositive)).toBeInTheDocument();
  });

  /** 줄마다 값을 따로 들고 있는다 — 한 줄을 치면 다른 줄이 지워지는 일이 없어야 한다. */
  it('한 줄에 쳐도 다른 줄의 값이 남는다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    await user.type(qtyBox(1), '10');
    await user.type(qtyBox(2), '5');

    expect(qtyBox(1)).toHaveValue('10');
    expect(qtyBox(2)).toHaveValue('5');
  });

  /** **C32** — 무엇을 얼마나 보낼지 정할 뿐, 이 회차에도 쓰기가 나가지 않는다. */
  it('줄을 고르고 수량을 쳐도 쓰기 요청이 없다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    await user.click(selectBox(1));
    await user.type(qtyBox(1), '10');

    expect(requestsTo(requests, ISSUES_PATH)).toHaveLength(0);
    expect(requests.map((request) => request.method)).toEqual(requests.map(() => 'GET'));
    expect(requests.map((request) => request.body)).toEqual(requests.map(() => null));
    expect(requests.length).toBeGreaterThan(0);
  });

  /**
   * **C35** — 버튼은 생겼으나 **값 목록이 비어 있는 동안에는 잠긴 채로만 보인다.**
   * 눌러도 아무 일이 없는 것이 아니라 **누를 수 없고 왜 그런지가 읽힌다.**
   */
  it('반품 처리 버튼이 잠긴 채로 사유와 함께 보인다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    const button = await screen.findByRole('button', { name: t.actions.submit });

    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription(t.actionReasons.codeListPending);
  });

  it('줄을 골라도 두 구획 어디에도 내부 번호가 없다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    await user.click(selectBox(1));
    await user.type(qtyBox(1), '10');

    expect(screen.getAllByText(ITEM_CODE).length).toBeGreaterThan(0);
    expectNoInternalIds();
  });
});

describe('SupplierReturnScreen — 줄 초안의 수명', () => {
  /**
   * **M27 · #43 — 내용이 같은 응답이 다시 온 갈래.**
   *
   * 되돌림 의존성에 **상세 응답 객체**가 들어가면 이 갈래에서 값이 사라진다. 다만 캐시의
   * 구조 공유 때문에 **`lines` 배열의 참조는 그대로 유지**되므로, 라인 배열을 넣은 형태는
   * 이 잣대를 지나간다 — 그 갈래는 바로 아래 테스트가 맡는다.
   */
  it('다시 조회해도 고른 줄과 친 수량이 남는다', async () => {
    const { user } = renderScreen(allRoutes([changingListRoute(), changingDetailRoute()]));

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    await user.click(selectBox(1));
    await user.type(qtyBox(1), '10');

    await refresh(user);

    /* 상세가 실제로 다시 왔다 — 응답이 안 바뀌어서 통과한 것이 아니다. */
    await screen.findByText('SAMPLE_GR_STATUS_CALL_2');

    expect(qtyBox(1)).toHaveValue('10');
    expect(selectBox(1)).toBeChecked();
  });

  /**
   * **M27 · #43 — 줄 구성이 실제로 달라진 갈래**(수명 표 10행 · 계획 결정 8).
   *
   * 「다시 조회」는 값을 버리려고 누르는 것이 아니다. 사라진 줄의 초안은 **표에 있는 줄만
   * 세는 것**으로 걸러지므로 **지우지 않아도 된다** — 지우면 다른 사람이 그 전표의 다른 줄을
   * 먼저 반품한 것만으로 **사용자가 치던 수량이 말없이 사라진다.**
   *
   * 앞 줄이 빠져 **표시 순번이 하나 당겨지는데도** 초안이 그 줄에 그대로 매여 있어야 한다 —
   * 초안의 키가 자리가 아니라 라인 번호임을 함께 잰다.
   */
  it('줄 하나가 사라져도 남은 줄에 친 수량이 살아 있다', async () => {
    const { user } = renderScreen(allRoutes([changingListRoute(), changingLinesRoute()]));

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    await user.click(selectBox(2));
    await user.type(qtyBox(2), '10');

    await refresh(user);

    /* 줄이 실제로 하나 빠졌다 — 같은 응답이 다시 와서 통과한 것이 아니다. */
    await waitFor(() => {
      expect(screen.getAllByRole('textbox', { name: /번째 줄 반품 수량$/ })).toHaveLength(
        goodsReceiptLineFixtures.length - 1,
      );
    });

    expect(qtyBox(1)).toHaveValue('10');
    expect(selectBox(1)).toBeChecked();
    expect(screen.getByText(t.selection.summary(1, 10, UOM_LABEL))).toBeInTheDocument();
  });

  /** 참조·잔액이 늦게 도착해도 초안을 건드리지 않는다(수명 표 9행). */
  it('잔액이 늦게 도착해도 친 수량이 사라지지 않는다', async () => {
    const { release, user } = renderScreen(allRoutes(), '', '', [BALANCES_PATH]);

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    await user.type(qtyBox(1), '10');

    release();

    await waitFor(() => {
      expect(
        screen.getAllByText(t.lineTable.onHandQtyPair(ON_HAND_9601, UOM_LABEL)).length,
      ).toBeGreaterThan(0);
    });

    expect(qtyBox(1)).toHaveValue('10');
  });

  /** 대상이 바뀌면 앞 전표의 수량은 뜻을 잃는다(수명 표 4행) — 남으면 남의 전표의 수량이 실린다. */
  it('다른 전표를 고르면 초안이 비워진다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    await user.click(selectBox(1));
    await user.type(qtyBox(1), '10');

    await selectReceipt(user, 'GR-2026-900002');
    await screen.findByText(t.empty.noLinesTitle);

    await selectReceipt(user, 'GR-2026-900001');
    await screen.findAllByText(ITEM_CODE);

    expect(qtyBox(1)).toHaveValue('');
    expect(selectBox(1)).not.toBeChecked();
  });

  /**
   * **주소를 바꾸는 길이 클릭 핸들러만이 아니다.** 뒤로가기·앞으로가기·주소 직접 편집은
   * 핸들러를 거치지 않으므로, 비우기를 핸들러에 두면 그 경로가 통째로 샌다.
   */
  it('주소로 대상을 바꿔도 초안이 비워진다', async () => {
    const { user } = renderScreen(allRoutes(), '?gr=9001', '?gr=9002');

    await screen.findAllByText(ITEM_CODE);

    await user.click(selectBox(1));
    await user.type(qtyBox(1), '10');

    await user.click(screen.getByRole('button', { name: '주소 이동' }));
    await screen.findByText(t.empty.noLinesTitle);

    await user.click(screen.getByRole('button', { name: t.actions.selectRow('GR-2026-900001') }));
    await screen.findAllByText(ITEM_CODE);

    expect(qtyBox(1)).toHaveValue('');
    expect(selectBox(1)).not.toBeChecked();
  });

  /** 조건을 바꾸면 `gr`가 풀리고 초안도 함께 비워진다(수명 표 1행). */
  it('조건을 바꾸면 초안이 비워진다', async () => {
    const { user } = renderScreen(allRoutes(), '?gr=9001');

    await screen.findAllByText(ITEM_CODE);

    await user.click(selectBox(1));
    await user.type(qtyBox(1), '10');

    await user.type(screen.getByLabelText(t.fields.q), 'GR-2026');
    await search(user);

    await screen.findByText(t.empty.noSelectionTitle);

    await user.click(screen.getByRole('button', { name: t.actions.selectRow('GR-2026-900001') }));
    await screen.findAllByText(ITEM_CODE);

    expect(qtyBox(1)).toHaveValue('');
    expect(selectBox(1)).not.toBeChecked();
  });
});

/**
 * **G1의 전환 — 배열이 차면 반품 처리가 살아난다.**
 *
 * 값 목록이 확정될 때 고칠 자리가 `code-options.ts`의 배열 하나뿐이라는 것이 이 화면의
 * 설계다. 배열만 채우고 다른 자리를 손대지 않은 채 화면이 열리는지를 여기서 고정한다.
 */
describe('SupplierReturnScreen — 코드 목록이 채워지면', () => {
  /* **M41 · C35** — 잠금을 상수로 굳히면 배열이 차도 열리지 않는다. */
  it('사유가 「목록 미확정」에서 「고르세요」로 바뀐다', async () => {
    fillCodeLists();

    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    expect(submitButton()).toBeDisabled();
    expect(submitButton()).not.toHaveAccessibleDescription(t.actionReasons.codeListPending);
    /* 줄이 먼저다 — 무엇을 보낼지가 누구에게 보낼지보다 앞선다(화면 차례 그대로). */
    expect(submitButton()).toHaveAccessibleDescription(t.reasons.selectNone);
  });

  it('준비 중 안내가 사라지고 코드를 고를 수 있다', async () => {
    fillCodeLists();

    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    const pane = screen.getByRole('region', { name: t.panes.form });

    expect(within(pane).queryByText(messages.pendingCode.note)).not.toBeInTheDocument();

    await chooseOption(user, t.fields.issueType, SAMPLE_ISSUE_TYPE);

    expect(screen.getByRole('combobox', { name: t.fields.issueType })).toHaveTextContent(
      SAMPLE_ISSUE_TYPE,
    );
  });

  /* 다 채우면 실제로 열린다 — 여기까지 와야 「차면 활성」이 값으로 고정된다. */
  it('줄과 반품 정보를 다 채우면 반품 처리가 열린다', async () => {
    const { requests } = await setupReadyToSubmit();

    expect(submitButton()).not.toBeDisabled();
    /* 짝 방향 — 열렸다고 저절로 나가지는 않는다. */
    expect(issueRequests(requests)).toHaveLength(0);
  });

  /*
   * **C35** — 값 목록이 비어 있는 동안에는 **요청이 0회**다. 잠금이 풀리지 않으므로 확인 창도
   * 열리지 않는다.
   */
  it('값 목록이 비어 있으면 줄과 수량을 채워도 잠긴 채 요청이 없다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);
    await pickLine(user);

    expect(submitButton()).toBeDisabled();
    expect(submitButton()).toHaveAccessibleDescription(t.actionReasons.codeListPending);
    expect(issueRequests(requests)).toHaveLength(0);
  });

  /* **C36** — 공급사와 출고 일시가 비면 각각 그 사유로 잠긴다. */
  it('공급사를 고르지 않으면 그 사유로 잠긴다', async () => {
    fillCodeLists();

    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);
    await pickLine(user);
    await chooseOption(user, t.fields.issueType, SAMPLE_ISSUE_TYPE);

    expect(submitButton()).toHaveAccessibleDescription(t.actionReasons.needsSupplier);
  });

  it('출고 일자와 시각이 비면 각각 그 사유로 잠긴다', async () => {
    fillCodeLists();

    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);
    await pickLine(user);
    await chooseOption(user, t.fields.supplier, PARTNER_LABEL);
    await chooseOption(user, t.fields.issueType, SAMPLE_ISSUE_TYPE);
    await chooseOption(user, t.fields.sourceDocumentType, SAMPLE_SOURCE_TYPE);
    await chooseOption(user, t.fields.destinationType, DESTINATION_TYPE_LABEL);
    await chooseOption(user, t.fields.reason, SAMPLE_REASON);

    /* 출고 일자 · 시각은 전표를 고를 때 공장 시각으로 미리 채워진다(사용자 지시 2026-11-27 · #360). */
    expect(submitButton()).toBeEnabled();
    expect(submitButton()).not.toHaveAccessibleDescription(t.actionReasons.needsIssuedDate);
    expect(submitButton()).not.toHaveAccessibleDescription(t.actionReasons.needsIssuedTime);
  });

  /*
   * **C37** — 계약이 코드에 `maxLength: 50`을 두었고 목이 51자를 400으로 되돌린다.
   * 값 목록이 채워질 때 그 값의 길이를 화면이 정하지 않으므로 **화면도 잰다.**
   */
  it('코드가 상한을 넘으면 인라인 오류를 내고 보내지 않는다', async () => {
    fillCodeLists();
    codeValues.reason = ['A'.repeat(51)];

    const { requests, user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);
    await pickLine(user);
    await chooseOption(user, t.fields.supplier, PARTNER_LABEL);
    await chooseOption(user, t.fields.issueType, SAMPLE_ISSUE_TYPE);
    await chooseOption(user, t.fields.sourceDocumentType, SAMPLE_SOURCE_TYPE);
    await chooseOption(user, t.fields.destinationType, DESTINATION_TYPE_LABEL);
    await chooseOption(user, t.fields.reason, 'A'.repeat(51));
    await pickDate(user, screen.getByLabelText(t.fields.issuedDate), '2026-08-06');
    setIssuedTime('09:12');

    await openConfirm(user);

    /* 창이 열리지 않고 그 칸에 오류가 선다 — 되돌릴 수 없는 요청은 나가기 전에 막는다. */
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText(t.errors.codeTooLong(50))).toBeInTheDocument();
    expect(issueRequests(requests)).toHaveLength(0);
  });

  /**
   * **계약이 도착지 유형을 값 셋으로 좁혔다**(#173) — 어휘 밖 값은 서버가 400으로 거절한다.
   *
   * 자리표시가 열려도 **계약이 모르는 값으로는 되돌릴 수 없는 쓰기가 나가지 않는다.**
   * 조립의 가드(`issue-request.ts`)와 호출부의 이른 반환이 함께 닫는 자리이며, 이 감지기가
   * 없으면 둘 중 어느 겹을 지워도 아무도 울지 않는다.
   */
  it('계약이 모르는 도착지 유형이 선택지에 실려도 요청이 나가지 않는다', async () => {
    fillCodeLists();
    codeValues.destinationType = [OUT_OF_CONTRACT_DESTINATION_TYPE];

    const { requests, user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);
    await pickLine(user);
    await fillReturnForm(user, OUT_OF_CONTRACT_DESTINATION_TYPE);

    await openConfirm(user);

    /* 창이 실제로 열렸음을 먼저 잡는다 — 음성 단언을 짝 양성과 같은 시점에 잰다. */
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent(OUT_OF_CONTRACT_DESTINATION_TYPE);

    await confirmSubmit(user);

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(issueRequests(requests)).toHaveLength(0);
  });
});

describe('SupplierReturnScreen — 확인 창', () => {
  /* **M42 · C38** — 버튼에서 곧바로 보내면 되돌릴 수 없는 조작에 확인이 없어진다. */
  it('누르면 창이 먼저 뜨고 확인 전에는 요청이 없다', async () => {
    const { requests, user } = await setupReadyToSubmit();

    await openConfirm(user);

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(issueRequests(requests)).toHaveLength(0);
  });

  /* **C39** — 창이 보이는 값이 **폼에 넣은 값과 같다.** 창에서 처음 보는 값이 있으면 안 된다. */
  it('창이 공급사·코드 넷·출고 일시·영업일·줄을 그대로 보인다', async () => {
    const { user } = await setupReadyToSubmit();

    await openConfirm(user);

    const dialog = screen.getByRole('dialog');

    expect(dialog).toHaveTextContent(PARTNER_LABEL);
    expect(dialog).toHaveTextContent(SAMPLE_ISSUE_TYPE);
    expect(dialog).toHaveTextContent(SAMPLE_SOURCE_TYPE);
    /* 도착지 유형은 계약이 적은 이름으로 보인다(#360) — 보내는 값은 `PARTNER` 그대로다. */
    expect(dialog).toHaveTextContent(t.codeNames.destinationType.PARTNER);
    expect(dialog).toHaveTextContent(SAMPLE_REASON);
    expect(dialog).toHaveTextContent('2026-08-06 09:12');
    expect(
      within(dialog).getByText(t.dialog.businessDateDerived('2026-08-06')),
    ).toBeInTheDocument();
    const targetLine = dialog.querySelector('.info-facts dl');
    expect(targetLine).toHaveTextContent(ITEM_LABEL);
    expect(targetLine).toHaveTextContent('LOT-2026-900010');
    expect(targetLine).toHaveTextContent(t.lineTable.returnQtyPair(30, UOM_LABEL));
    expect(within(dialog).getByText(t.dialog.submitNoUndoHere)).toBeInTheDocument();
    expect(within(dialog).getByText(t.dialog.submitLotHoldKept)).toBeInTheDocument();

    /* **M50 · C50** — 창에도 내부 번호가 없다. 공급사는 **이름으로** 다시 보인다. */
    for (const id of INTERNAL_IDS) {
      expect(dialog.textContent ?? '').not.toContain(id);
    }
  });

  /*
   * **위험 10** — 상한을 확인하지 못한 줄이 **보낼 줄에 섞여 있을 때만** 그 사실을 밝힌다.
   * 늘 세워 두면 전부 확인된 화면에서도 사용자가 상한이 없는 줄 알고, 세우지 않으면
   * 확인하지 못한 채 보내는 사실이 어디에도 남지 않는다.
   */
  it('상한을 확인하지 못한 줄이 섞이면 창이 그 사실을 밝힌다', async () => {
    const { user } = await setupReadyToSubmit();

    await openConfirm(user);

    /* 짝 방향 — 확인된 줄만 골랐을 때는 그 안내가 없다. */
    expect(
      within(screen.getByRole('dialog')).queryByText(t.dialog.submitOnHandUnknown),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.actions.keepEditing }));

    /* 둘째 줄은 그 품목의 잔액이 아예 오지 않는다 — 「확인하지 못함」 갈래다. */
    await pickLine(user, 2, '5');
    await openConfirm(user);

    expect(
      within(screen.getByRole('dialog')).getByText(t.dialog.submitOnHandUnknown),
    ).toBeInTheDocument();
  });

  /* **M43·M44 · C40** — 창 둘 다 선택칸이 없다(#45가 걸릴 자리를 만들지 않는다). */
  it('두 창 안에 선택칸이 없다', async () => {
    const { user } = await setupReadyToSubmit();

    await openConfirm(user);
    expect(within(screen.getByRole('dialog')).queryAllByRole('combobox')).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: t.actions.keepEditing }));
    await user.click(discardButton());

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(within(screen.getByRole('dialog')).queryAllByRole('combobox')).toHaveLength(0);
  });

  /*
   * **M35 · C42** — 창이 열린 채 **주소로** 대상이 바뀌면 창이 닫힌다. 이 길은 클릭 핸들러를
   * 거치지 않아 잠금·가드가 닿지 않는다(뒤로가기·앞으로가기·주소 직접 편집).
   */
  it('창이 열린 채 주소로 대상이 바뀌면 닫히고 요청이 없다', async () => {
    const { requests, user } = await setupReadyToSubmit(allRoutes(), '?gr=9001', 'gr=9002');

    await openConfirm(user);
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '주소 이동' }));

    await waitFor(() => {
      expect(currentLocation()).toContain('gr=9002');
    });

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(issueRequests(requests)).toHaveLength(0);
  });

  /* 대상이 그대로면 창이 남아 있어야 한다 — 늘 닫으면 확인 창 자체가 쓸모없어진다. */
  it('대상이 그대로면 창이 남는다', async () => {
    const { user } = await setupReadyToSubmit();

    await openConfirm(user);
    await user.type(screen.getByLabelText(t.fields.remarks), '합');

    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('계속 입력을 누르면 창이 닫히고 요청이 나가지 않는다', async () => {
    const { requests, user } = await setupReadyToSubmit();

    await openConfirm(user);
    await user.click(screen.getByRole('button', { name: t.actions.keepEditing }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(issueRequests(requests)).toHaveLength(0);
  });

  /**
   * **M45 — 보내는 자리의 재검사가 홀로 서는 자리.**
   *
   * 창이 열린 동안 **다른 사람이 그 줄을 먼저 반품하면** 다시 조회에서 줄이 사라진다. 대상은
   * 그대로라 창을 닫는 effect가 깨어나지 않는다 — 즉 **창은 열려 있는데 보낼 줄이 없는 상태**가
   * 실제로 만들어진다. 여기서 확인을 누르면, 보내는 자리가 다시 보지 않는 한 사라진 줄이 나간다.
   */
  it('창이 열린 동안 상한이 줄면 확인해도 요청이 나가지 않는다', async () => {
    fillCodeLists();

    const { requests, queryClient, user } = renderScreen(
      allRoutes([changingBalancesRoute()]),
      '?gr=9001',
    );

    await screen.findAllByText(ITEM_CODE);
    /* 상한(120) 안이지만 **한 번 줄면 넘는** 수량이다 — 그 사이가 이 잣대의 자리다. */
    await pickLine(user, 1, '115');
    await fillReturnForm(user);

    expect(submitButton()).not.toBeDisabled();

    await openConfirm(user);
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    /* 다른 사람이 그 LOT을 먼저 반품했다 — 잔액만 새로 오고 **줄 집합은 그대로**다. */
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: balanceKeys.onHand(9701, 9301) });
    });

    await screen.findByText(t.lineTable.onHandQtyPair(ON_HAND_9601 - 10, UOM_LABEL));

    /* 대상도 줄도 그대로다 — 창을 닫는 effect도, 빈 라인 가드도 여기서는 서지 않는다. */
    expect(currentLocation()).toContain('gr=9001');
    expect(qtyBox(1)).toHaveValue('115');

    await confirmSubmit(user);

    expect(issueRequests(requests)).toHaveLength(0);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    /* 짝 방향 — 왜 나가지 않았는지가 화면에 남는다. */
    expect(submitButton()).toBeDisabled();
    expect(submitButton()).toHaveAccessibleDescription(t.reasons.selectQtyInvalid);
  });

  it('창이 열린 동안 고른 줄이 사라지면 확인해도 요청이 나가지 않는다', async () => {
    const { requests, queryClient, user } = await setupReadyToSubmit(
      allRoutes([changingLinesRoute()]),
      '?gr=9001',
    );

    await openConfirm(user);
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: receiptKeys.detail(9001) });
    });

    /* 새 라인 응답이 실제로 적용된 뒤에 본다 — 적용 전에 검사하면 늘 참인 단언이 된다. */
    await waitFor(() => {
      expect(screen.queryByRole('checkbox', { name: t.lineTable.selectLabel(3) })).toBeNull();
    });

    /* 대상은 그대로다 — 창을 닫는 effect가 깨어나지 않았음을 값으로 밝힌다. */
    expect(currentLocation()).toContain('gr=9001');

    await confirmSubmit(user);

    expect(issueRequests(requests)).toHaveLength(0);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    /* 짝 방향 — 왜 나가지 않았는지가 화면에 남는다. */
    expect(submitButton()).toBeDisabled();
    expect(submitButton()).toHaveAccessibleDescription(t.reasons.selectNone);
  });
});

describe('SupplierReturnScreen — 실제로 보내는 것', () => {
  /**
   * **M40 · C43 · 위험 1** — 이 화면에서 가장 비싼 한 줄이다.
   *
   * 목은 `postImmediately`를 생략해도 201을 준다(실측) — 빠뜨리면 전표만 만들어지고 전기되지
   * 않는데 화면은 성공으로 보이며, **이 화면에는 나중에 전기할 수단이 없다.**
   */
  it('본문에 `postImmediately: true`와 `sendToErp`가 늘 실린다', async () => {
    const { requests, user } = await setupReadyToSubmit();

    await openConfirm(user);
    await confirmSubmit(user);

    await waitFor(() => {
      expect(issueRequests(requests)).toHaveLength(1);
    });

    const body = issueRequests(requests)[0]?.body as Record<string, unknown>;

    expect(body.postImmediately).toBe(true);
    expect(body.sendToErp).toBe(true);
    expect(Object.keys(body)).toEqual(expect.arrayContaining(['postImmediately', 'sendToErp']));
  });

  /* **C43·C44·C45·C46** — 계약이 요구하는 열이 전부, 고른 전표와 표의 줄에서 나온다. */
  it('본문이 고른 전표와 표의 줄에서 나온다', async () => {
    const { requests, user } = await setupReadyToSubmit();

    await openConfirm(user);
    await confirmSubmit(user);

    await waitFor(() => {
      expect(issueRequests(requests)).toHaveLength(1);
    });

    const body = issueRequests(requests)[0]?.body as Record<string, unknown>;

    expect(body.sourceDocumentId).toBe(9001);
    expect(body.sourceWarehouseId).toBe(9701);
    expect(body.destinationId).toBe(9901);
    expect(body.issueTypeCode).toBe(SAMPLE_ISSUE_TYPE);
    expect(body.sourceDocumentTypeCode).toBe(SAMPLE_SOURCE_TYPE);
    expect(body.destinationTypeCode).toBe(DESTINATION_TYPE);
    expect(body.reasonCode).toBe(SAMPLE_REASON);
    expect(body.issuedAt).toMatch(/^2026-08-06T09:12:00[+-]\d{2}:\d{2}$/);
    expect(body.businessDate).toBe('2026-08-06');
    expect(body.occurredAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/);
    expect(body.lines).toEqual([
      { itemId: 9301, lotId: 9601, issueQty: 30, uomId: 9501, sourceLocationId: 9801 },
    ]);
  });

  /*
   * **M39** — 고르지 않은 줄은 실리지 않는다. 초안에 수량이 남아 있어도 마찬가지다
   * (선택을 풀어도 친 값을 지우지 않으므로 실제로 일어나는 상태다).
   */
  it('고르지 않은 줄의 수량은 실리지 않는다', async () => {
    const { requests, user } = await setupReadyToSubmit();

    /* 둘째 줄에 값을 쳐 두고 고르지는 않는다 — 칸이 잠기지 않은 줄이라야 성립한다. */
    await user.type(qtyBox(2), '5');

    await openConfirm(user);
    await confirmSubmit(user);

    await waitFor(() => {
      expect(issueRequests(requests)).toHaveLength(1);
    });

    const body = issueRequests(requests)[0]?.body as { lines: unknown[] };

    expect(body.lines).toHaveLength(1);
  });

  /*
   * **C47** — 새 전표에는 매길 버전이 없다. 화면이 들고 있는 토큰은 **고른 입고 전표**의
   * 것이라 실으면 서로 다른 자원의 버전을 비교하게 된다.
   */
  it('`If-Match`를 보내지 않고 멱등 키는 보낸다', async () => {
    const { requests, user } = await setupReadyToSubmit();

    await openConfirm(user);
    await confirmSubmit(user);

    await waitFor(() => {
      expect(issueRequests(requests)).toHaveLength(1);
    });

    const headers = issueRequests(requests)[0]?.headers;

    expect(headers?.has('If-Match')).toBe(false);
    /* 짝 방향 — 계약이 필수로 두는 헤더는 실제로 실렸다(헤더 자체가 빠진 것이 아니다). */
    expect(headers?.get('Idempotency-Key') ?? '').not.toBe('');
  });

  /* **C55** — 전기·취소·라인 치환 경로를 부르지 않는다. 부르는 자리 자체가 없다. */
  it('전기·취소·라인 치환 경로로 나가지 않는다', async () => {
    const { requests, user } = await setupReadyToSubmit();

    await openConfirm(user);
    await confirmSubmit(user);

    await waitFor(() => {
      expect(issueRequests(requests)).toHaveLength(1);
    });

    expect(
      requests
        .filter((request) => request.url.pathname !== ISSUES_PATH)
        .map((request) => request.url.pathname)
        .filter((pathname) => pathname.startsWith('/logistics/goods-issues')),
    ).toEqual([]);
    expectNoUnknownPath(requests);
  });
});

describe('SupplierReturnScreen — 전송 중', () => {
  /*
   * **C41 · M33** — 응답을 붙잡아 둔 채 연타해도 요청은 **1회**다. 멱등 키가 호출마다 새로
   * 만들어지므로(이 저장소 이슈로 추적 중) 두 번 나가면 **전표 두 벌**이 된다.
   */
  it('연타해도 요청이 1회이고 컨트롤이 잠긴다', async () => {
    const { requests, release, user } = await setupReadyToSubmit(allRoutes(), '', '', [
      ISSUES_PATH,
    ]);

    await openConfirm(user);
    await confirmSubmit(user);

    await waitFor(() => {
      expect(issueRequests(requests)).toHaveLength(1);
    });

    /* 첫째 겹 — 눈에 보이는 컨트롤이 전부 닫혔다. */
    expect(submitButton()).toBeDisabled();
    expect(discardButton()).toBeDisabled();
    expect(screen.getByRole('button', { name: messages.common.search })).toBeDisabled();
    expect(screen.getByRole('button', { name: t.actions.refresh })).toBeDisabled();
    /* 행에는 disabled 가 없다(행 클릭 · 사용자 지시 2026-11-26) — 눌러도 고른 전표가 바뀌지 않음을 잰다. */
    await user.click(screen.getByRole('button', { name: t.actions.selectRow('GR-2026-900002') }));
    expect(currentLocation()).toContain('gr=9001');
    expect(currentLocation()).not.toContain('gr=9002');
    expect(selectBox(1)).toBeDisabled();
    expect(qtyBox(1)).toBeDisabled();
    expect(screen.getByRole('combobox', { name: t.fields.supplier })).toBeDisabled();

    await user.click(submitButton());

    expect(issueRequests(requests)).toHaveLength(1);

    release();

    await screen.findByRole('status', { name: t.result.label });
  });

  /**
   * **M34(둘째 겹)** — 조건 칩의 ×는 디자인 시스템이 잠금을 받지 않아 **열려 있다.**
   * 그 길로 들어오면 조건이 바뀌며 고른 전표가 풀리고, 앞서 보낸 반품의 결과가 **다른 전표
   * 맥락에** 나타난다. 첫째 겹이 닿지 않는 자리라 핸들러 가드가 홀로 막는다.
   */
  it('전송 중에는 조건 칩의 ×로도 대상이 바뀌지 않는다', async () => {
    /* 칩은 「조건 더보기」에 접힌 조건에만 선다(C-6) — 상태로 건다. */
    const { release, user } = await setupReadyToSubmit(allRoutes(), '?st=SAMPLE_ST_A&gr=9001', '', [
      ISSUES_PATH,
    ]);

    await openConfirm(user);
    await confirmSubmit(user);

    await waitFor(() => {
      expect(submitButton()).toBeDisabled();
    });

    const chip = screen.getByRole('button', { name: t.filters.chipRemoveStatus });

    /* 짝 방향 — ×는 실제로 눌리는 상태다(잠겨서 아무 일이 없는 것이 아니다). */
    expect(chip).not.toBeDisabled();

    await user.click(chip);

    expect(currentLocation()).toContain('st=SAMPLE_ST_A');
    expect(currentLocation()).toContain('gr=9001');

    release();

    await screen.findByRole('status', { name: t.result.label });
  });
});

describe('SupplierReturnScreen — 처리 성공', () => {
  /** 성공 상태까지 간다. 돌려주는 것은 그 회차의 기록과 조작 수단이다. */
  const succeed = async (
    routes: StubRoute[] = allRoutes(),
    search = '',
  ): Promise<ReturnType<typeof renderScreen>> => {
    const rendered = await setupReadyToSubmit(routes, search);

    await openConfirm(rendered.user);
    await confirmSubmit(rendered.user);
    await screen.findByRole('status', { name: t.result.label });

    return rendered;
  };

  /*
   * **C48** — 초안 두 벌이 비고 `gr`는 남는다. 초안이 남으면 **한 번 더 누르는 사고**가 생기고,
   * `gr`가 사라지면 방금 무엇으로부터 반품했는지 화면에서 읽을 수 없다.
   */
  it('초안 두 벌이 비고 고른 전표는 남는다', async () => {
    await succeed(allRoutes(), '?gr=9001');

    expect(selectBox(1)).not.toBeChecked();
    expect(qtyBox(1)).toHaveValue('');
    expect(screen.getByRole('combobox', { name: t.fields.supplier })).not.toHaveTextContent(
      PARTNER_LABEL,
    );
    expect(currentLocation()).toContain('gr=9001');
  });

  /*
   * **C48 · 캐시 키 분리** — 목록·상세·잔액은 다시 부르고 **이름 참조 여섯은 부르지 않는다.**
   * 앞머리를 한 키로 묶었다면 이름까지 함께 날아가 요청이 이유 없이 늘고, 그때 상세가 새
   * 참조로 오며 **치던 값이 사라지는** 길이 열린다.
   */
  it('목록·상세·잔액을 다시 부르고 이름 참조는 다시 부르지 않는다', async () => {
    const { requests } = await succeed(allRoutes(), '?gr=9001');

    await waitFor(() => {
      expect(requestsTo(requests, LIST_PATH)).toHaveLength(2);
    });

    expect(requestsTo(requests, DETAIL_PATH)).toHaveLength(2);
    /* 잔액은 고유 품목 둘이라 한 회차에 2건씩이다. */
    expect(requestsTo(requests, BALANCES_PATH)).toHaveLength(4);

    for (const path of ITEM_PATHS) {
      expect(requestsTo(requests, path)).toHaveLength(1);
    }
    expect(requestsTo(requests, UOMS_PATH)).toHaveLength(1);
    expect(requestsTo(requests, LOCATIONS_PATH)).toHaveLength(1);
    expect(requestsTo(requests, PARTNERS_PATH)).toHaveLength(1);
    expect(requestsTo(requests, WAREHOUSES_PATH)).toHaveLength(1);
  });

  /*
   * **C49 · M36 · M37** — 결과가 **서버가 준 것만** 말한다. 목이 `postImmediately: true`에도
   * `DRAFT`를 되돌려 주므로 상태 코드로 「전기 완료」를 판정했다면 그 자리에서 거짓말을 한다.
   */
  it('전표 번호·상태 코드·서버가 준 줄·ERP 적재를 낸다', async () => {
    await succeed();

    const pane = screen.getByRole('status', { name: t.result.label });

    expect(pane).toHaveTextContent('GI-2026-950001');
    expect(pane).toHaveTextContent('SAMPLE_GI_STATUS_A');
    expect(within(pane).getByText(t.result.erpQueued)).toBeInTheDocument();
    expect(within(pane).getByText(t.result.notConfirmed)).toBeInTheDocument();
    expect(pane.textContent ?? '').not.toContain('재고가 차감');
    expect(pane.textContent ?? '').not.toContain('전기 완료');
  });

  /*
   * **서버가 준 배열을 그린다** — 화면이 보낸 줄은 하나인데 응답은 둘이다. 화면이 센 줄 수를
   * 쓰면 이 둘이 갈리는 것을 아무도 보지 못한다.
   */
  it('줄 목록이 화면이 보낸 줄이 아니라 서버가 준 줄이다', async () => {
    await succeed();

    const pane = screen.getByRole('status', { name: t.result.label });

    expect(pane).toHaveTextContent(
      t.result.linePair(ITEM_LABEL, 'LOT-2026-900010', t.lineTable.returnQtyPair(30, UOM_LABEL)),
    );
    expect(pane).toHaveTextContent('LOT-2026-900011');
  });

  /* **C50 · M50** — 결과 어디에도 내부 번호가 없고 도착지 이름을 풀지 않는다. */
  it('결과에 내부 번호가 없다', async () => {
    await succeed();

    const pane = screen.getByRole('status', { name: t.result.label });

    /* 짝 방향 — 이름과 업무 번호는 실제로 그려졌다. */
    expect(pane.textContent ?? '').toContain(ITEM_LABEL);
    expect(pane.textContent ?? '').toContain('GI-2026-950001');

    for (const id of INTERNAL_IDS) {
      expect(pane.textContent ?? '').not.toContain(id);
    }
  });

  /* 성공 뒤에는 확인 창이 닫혀 있고 실패 배너도 없다(수명 표 11행). */
  it('창이 닫히고 배너가 없다', async () => {
    await succeed();

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByText(messages.httpError.title)).not.toBeInTheDocument();
  });
});

describe('SupplierReturnScreen — 처리 실패', () => {
  /** 실패까지 간다. 응답 갈래만 바꿔 같은 자리를 네 번 지난다. */
  const fail = async (route: StubRoute): Promise<ReturnType<typeof renderScreen>> => {
    const rendered = await setupReadyToSubmit(allRoutes([route]));

    await openConfirm(rendered.user);
    await confirmSubmit(rendered.user);

    return rendered;
  };

  /*
   * **C51** — 400은 서버가 준 문구를 그대로 내고 **입력이 남는다.** 지우면 처음부터 다시 친다.
   */
  it('검증 실패는 서버 문구를 내고 입력이 남는다', async () => {
    await fail(
      failingPostRoute(400, {
        errors: [{ scope: 'field', field: 'remarks', code: 'INVALID', message: '합성 서버 오류' }],
      }),
    );

    expect(await screen.findByText('합성 서버 오류')).toBeInTheDocument();
    expect(qtyBox(1)).toHaveValue('30');
    expect(screen.getByRole('combobox', { name: t.fields.supplier })).toHaveTextContent(
      PARTNER_LABEL,
    );
    expect(screen.queryByRole('status', { name: t.result.label })).not.toBeInTheDocument();
  });

  /* **M51** — 같은 권한으로 다시 불러도 같은 답이 온다. 재시도를 권하지 않는다. */
  it('권한 없음은 다른 문구이고 「최신 불러오기」가 없다', async () => {
    await fail(failingPostRoute(403));

    expect(await screen.findByText(messages.httpError.forbidden)).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: messages.conflict.reloadAction }),
    ).not.toBeInTheDocument();
  });

  /*
   * **M51 · C51** — 충돌만 다시 읽어 풀린다. 다른 갈래에 「최신 불러오기」를 내면
   * 사용자가 입력만 버리게 된다.
   */
  it('충돌에만 「최신 불러오기」가 붙는다', async () => {
    await fail(failingPostRoute(409, { conflictCause: 'user', message: '' }));

    expect(await screen.findByText(messages.conflict.user)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: messages.conflict.reloadAction }),
    ).toBeInTheDocument();
  });

  /*
   * **M52 · C52** — 응답을 받지 못한 갈래에만 「전달됐는지 확인할 수 없습니다」가 붙는다.
   * 멱등 키가 호출마다 새로 만들어져 그대로 다시 누르면 **반품이 두 번 나갈 수 있다.**
   */
  it('응답이 없으면 확인 불가 안내가 함께 붙는다', async () => {
    await fail(brokenPostRoute());

    expect(await screen.findByText(messages.httpError.offline)).toBeInTheDocument();
    expect(screen.getByText(t.notes.submitRecheck)).toBeInTheDocument();
  });

  it('다른 갈래에는 확인 불가 안내가 붙지 않는다', async () => {
    await fail(failingPostRoute(403));

    expect(await screen.findByText(messages.httpError.forbidden)).toBeInTheDocument();
    expect(screen.queryByText(t.notes.submitRecheck)).not.toBeInTheDocument();
  });

  /*
   * **성공 뒤 실패** — 앞 성공의 전표 번호가 남아 있으면 사용자가 그것을 방금 만들어진
   * 것으로 읽는다(수명 표 12행).
   */
  it('성공 뒤 다시 보내 실패하면 결과가 사라지고 배너가 선다', async () => {
    let call = 0;
    const flakyRoute: StubRoute = {
      match: (request) =>
        request.method === 'POST' && new URL(request.url).pathname === ISSUES_PATH,
      respond: () => {
        call += 1;

        return call === 1
          ? jsonResponse(
              { goodsIssue: goodsIssue(), lines: goodsIssueLineFixtures },
              { status: 201 },
            )
          : jsonResponse({ message: '' }, { status: 403 });
      },
    };

    const { user } = await setupReadyToSubmit(allRoutes([flakyRoute]));

    await openConfirm(user);
    await confirmSubmit(user);
    await screen.findByRole('status', { name: t.result.label });

    /* 초안이 비었으니 다시 채운다 — 성공이 초안을 비우는 것이 이 화면의 규칙이다. */
    await pickLine(user);
    await fillReturnForm(user);
    await openConfirm(user);
    await confirmSubmit(user);

    expect(await screen.findByText(messages.httpError.forbidden)).toBeInTheDocument();
    expect(screen.queryByRole('status', { name: t.result.label })).not.toBeInTheDocument();
  });
});

/**
 * **실패 배너는 자기 대상보다 오래 살지 않는다** — 세 형태를 각각 잰다.
 *
 * 안 지움(M46) · 너무 지움(M47) · 늘 지움(M48). 셋 중 하나만 재면 나머지 둘이 조용히 뚫린다.
 */
describe('SupplierReturnScreen — 실패 배너의 수명', () => {
  const failOnce = async (search: string): Promise<ReturnType<typeof renderScreen>> => {
    const rendered = await setupReadyToSubmit(allRoutes([failingPostRoute(403)]), search);

    await openConfirm(rendered.user);
    await confirmSubmit(rendered.user);
    await screen.findByText(messages.httpError.forbidden);

    return rendered;
  };

  /* **M48(늘 지움)** — 정리 effect의 의존성이 무너지면 매 렌더 지워져 **배너가 아예 안 보인다.** */
  it('실패한 자리에 배너가 그대로 선다', async () => {
    const { user } = await failOnce('?gr=9001');

    /* 렌더를 여러 번 유발해도 남는다 — 「늘 지움」이면 여기서 사라진다. */
    await user.type(screen.getByLabelText(t.fields.remarks), '합성');

    expect(screen.getByText(messages.httpError.forbidden)).toBeInTheDocument();
  });

  /* **M47(너무 지움)** — 줄 선택·수량·정보 입력은 같은 대상에 대한 조작이라 배너가 남아야 한다. */
  it('줄 선택과 수량을 바꿔도 배너가 남는다', async () => {
    const { user } = await failOnce('?gr=9001');

    await user.click(selectBox(2));
    await user.type(qtyBox(2), '5');

    expect(screen.getByText(messages.httpError.forbidden)).toBeInTheDocument();
  });

  /* **M46(안 지움)** — 전표가 바뀌면 배너가 가리킬 것이 없다. 남으면 화면이 어긋난 두 말을 한다. */
  it('다른 전표로 옮기면 배너가 사라진다', async () => {
    const { user } = await failOnce('?gr=9001');

    await user.click(screen.getByRole('button', { name: t.actions.selectRow('GR-2026-900002') }));

    await waitFor(() => {
      expect(currentLocation()).toContain('gr=9002');
    });

    expect(screen.queryByText(messages.httpError.forbidden)).not.toBeInTheDocument();
  });

  /* 주소로 대상이 바뀌는 길도 같다 — 클릭 핸들러를 거치지 않는다. */
  it('주소로 대상이 바뀌어도 배너가 사라진다', async () => {
    const { user } = await setupReadyToSubmit(
      allRoutes([failingPostRoute(403)]),
      '?gr=9001',
      'gr=9002',
    );

    await openConfirm(user);
    await confirmSubmit(user);
    await screen.findByText(messages.httpError.forbidden);

    await user.click(screen.getByRole('button', { name: '주소 이동' }));

    await waitFor(() => {
      expect(currentLocation()).toContain('gr=9002');
    });

    expect(screen.queryByText(messages.httpError.forbidden)).not.toBeInTheDocument();
  });
});

describe('SupplierReturnScreen — 입력 지우기', () => {
  /* 버릴 것이 없으면 잠긴다 — 눌러도 아무 일이 없는 버튼은 화면을 고장으로 읽히게 한다. */
  it('버릴 것이 없으면 잠기고 사유가 화면 읽기용으로만 붙는다', async () => {
    fillCodeLists();

    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    /* 전표를 고르면 자동으로 채운 값이 있어 지울 것이 있다(#360) — 지우고 나면 잠긴다. */
    expect(discardButton()).toBeEnabled();
    await user.click(discardButton());
    await user.click(screen.getByRole('button', { name: t.actions.confirmDiscard }));

    expect(discardButton()).toBeDisabled();
    expect(discardButton()).toHaveAccessibleDescription(t.actionReasons.nothingToDiscard);
    expect(screen.getByText(t.actionReasons.nothingToDiscard)).toHaveClass('visually-hidden');
  });

  /* **C40의 짝** — 친 값이 말없이 사라지지 않는다. 확인 창을 거쳐야 지워진다. */
  it('두 초안을 확인 창을 거쳐 함께 버린다', async () => {
    const { requests, user } = await setupReadyToSubmit();

    await user.click(discardButton());
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.actions.confirmDiscard }));

    expect(qtyBox(1)).toHaveValue('');
    expect(selectBox(1)).not.toBeChecked();
    expect(screen.getByRole('combobox', { name: t.fields.supplier })).not.toHaveTextContent(
      PARTNER_LABEL,
    );
    /* **서버를 부르지 않는다** — 이 화면의 「버리기」는 보내기 전 복귀다. */
    expect(issueRequests(requests)).toHaveLength(0);
  });

  it('계속 입력을 누르면 초안이 그대로다', async () => {
    const { user } = await setupReadyToSubmit();

    await user.click(discardButton());
    await user.click(screen.getByRole('button', { name: t.actions.keepEditing }));

    expect(qtyBox(1)).toHaveValue('30');
  });
});

/**
 * **초안 두 벌의 수명이 갈린다**(계획 수명 표 1~5행).
 *
 * 매인 대상이 다르다 — 줄·수량은 **그 전표의 줄**에, 반품 정보는 **반품이라는 행위**에 매인다.
 * 한쪽만 재면 나머지가 조용히 함께 비워지거나 함께 남는다. **양방향으로 잰다.**
 */
describe('SupplierReturnScreen — 대상이 바뀔 때 두 초안', () => {
  /** 9001에서 줄·수량과 반품 정보를 채운 뒤 9002로 옮긴다. */
  const moveToOtherReceipt = async (): Promise<ReturnType<typeof renderScreen>> => {
    const rendered = await setupReadyToSubmit(allRoutes(), '?gr=9001');

    await rendered.user.click(
      screen.getByRole('button', { name: t.actions.selectRow('GR-2026-900002') }),
    );

    await waitFor(() => {
      expect(currentLocation()).toContain('gr=9002');
    });

    return rendered;
  };

  /*
   * **U34** — 같은 공급사에 여러 전표를 잇달아 되돌려 보내는 것이 흔한 쓰임이다. 전표를
   * 옮길 때마다 공급사·코드 넷·일시를 다시 치게 하면 사용자는 값을 잃지 않으려고 전표를
   * 한 번에 하나씩만 다루게 된다.
   */
  it('전표를 옮겨도 반품 정보는 그대로 남는다', async () => {
    await moveToOtherReceipt();

    expect(screen.getByRole('combobox', { name: t.fields.supplier })).toHaveTextContent(
      PARTNER_LABEL,
    );
    expect(screen.getByRole('combobox', { name: t.fields.issueType })).toHaveTextContent(
      SAMPLE_ISSUE_TYPE,
    );
    expect(screen.getByRole('combobox', { name: t.fields.sourceDocumentType })).toHaveTextContent(
      SAMPLE_SOURCE_TYPE,
    );
    expect(screen.getByRole('combobox', { name: t.fields.destinationType })).toHaveTextContent(
      DESTINATION_TYPE_LABEL,
    );
    expect(screen.getByRole('combobox', { name: t.fields.reason })).toHaveTextContent(
      SAMPLE_REASON,
    );
    expect(screen.getByLabelText(t.fields.issuedDate)).toHaveTextContent('2026-08-06');
    expect(screen.getByLabelText(t.fields.issuedTime)).toHaveValue('09:12');
  });

  /*
   * **짝 방향** — 줄·수량은 같은 조작에서 **비워진다.** 앞 전표의 줄 번호는 새 전표에서 뜻이
   * 없고, 그대로 두면 남의 전표의 수량이 실린다. 9002는 라인이 0건이라 표에 칸이 없으므로
   * 되돌아와서 본다.
   */
  it('전표를 옮기면 줄과 수량은 비워진다', async () => {
    const { user } = await moveToOtherReceipt();

    await user.click(screen.getByRole('button', { name: t.actions.selectRow('GR-2026-900001') }));
    await screen.findAllByText(ITEM_CODE);

    expect(selectBox(1)).not.toBeChecked();
    expect(qtyBox(1)).toHaveValue('');
    /* 짝의 짝 — 반품 정보는 되돌아온 뒤에도 그대로다. */
    expect(screen.getByRole('combobox', { name: t.fields.supplier })).toHaveTextContent(
      PARTNER_LABEL,
    );
  });

  /*
   * **R3-2** — 정정 4가 만든 **새 상태**를 겨눈다: 전표를 옮긴 직후에는 **줄 초안만 비고
   * 반품 정보는 남는다.** 「버릴 것이 있는가」가 줄 초안만 본다면 그 상태에서 「입력 지우기」가
   * 잠기고 **「지울 입력이 없습니다」라는 사실이 아닌 문장**이 서며, 남은 초안을 버릴 수단이
   * 화면에서 사라진다.
   */
  it('줄만 빈 상태에서도 입력 지우기가 열려 있다', async () => {
    await moveToOtherReceipt();

    expect(discardButton()).not.toBeDisabled();
    expect(discardButton()).not.toHaveAccessibleDescription(t.actionReasons.nothingToDiscard);
  });

  /*
   * **U33** — 결과 구획은 **그 전표에 매인 사실**이다. 남으면 전표 A의 「반품 전표를
   * 만들었습니다」가 전표 B의 라인 표 아래에 그대로 선다(실패 배너와 같은 문법).
   */
  it('전표를 옮기면 앞 전표의 결과 구획이 사라진다', async () => {
    const { user } = await setupReadyToSubmit(allRoutes(), '?gr=9001');

    await openConfirm(user);
    await confirmSubmit(user);
    await screen.findByRole('status', { name: t.result.label });

    await user.click(screen.getByRole('button', { name: t.actions.selectRow('GR-2026-900002') }));

    await waitFor(() => {
      expect(currentLocation()).toContain('gr=9002');
    });

    expect(screen.queryByRole('status', { name: t.result.label })).not.toBeInTheDocument();
  });

  /* 짝 방향 — 같은 전표에 머무는 동안에는 결과가 남는다(늘 지우면 결과를 읽을 수 없다). */
  it('같은 전표에 머무는 동안에는 결과가 남는다', async () => {
    const { user } = await setupReadyToSubmit(allRoutes(), '?gr=9001');

    await openConfirm(user);
    await confirmSubmit(user);
    await screen.findByRole('status', { name: t.result.label });

    await user.type(screen.getByLabelText(t.fields.remarks), '합성');

    expect(screen.getByRole('status', { name: t.result.label })).toBeInTheDocument();
  });
});

/**
 * **확인 창의 줄 = 실제로 보낼 줄.**
 *
 * 「확인한 것과 나가는 것이 갈린다」가 이 화면이 가장 경계한 어긋남이다(계획 결정 12).
 * 창과 요청이 각자 목록을 만들면 거르는 조건이 갈릴 수 있고, 그때 **창에 뜨는데 요청에는 없는
 * 줄**(또는 그 반대)이 생긴다. 그 갈림이 **정상 경로로 실제로 만들어지는** 상태를 세워서 잰다 —
 * 선택을 풀어도 친 수량이 남으므로(PR ② 판단 ④) **고르지 않았는데 수량이 있는 줄**이 실재한다.
 */
describe('SupplierReturnScreen — 확인 창과 요청의 줄이 같다', () => {
  /** 창에 그려진 줄 문구를 차례대로 모은다. */
  /** 창의 한 줄 글자 — 품목 · LOT | 「반품 수량 N 단위」(시안 2026-11-27 · #360). */
  /* 「반품 대상」 상자(창의 첫 상자)의 줄 하나 — 이름(위) · 값(아래) 칸 셋(품목 · 자재 LOT · 반품 수량 · 정보 표시 팝업 시안 #360). */
  const dialogLine = (item: string, lot: string, qty: string): string =>
    `${t.dialog.item}${item}${t.lineTable.lot}${lot}${t.dialog.returnQty}${qty}`;

  const dialogLineTexts = (): string[] =>
    [
      ...(screen.getByRole('dialog').querySelector('.info-facts')?.querySelectorAll('dl') ?? []),
    ].map((row) => row.textContent ?? '');

  /** 요청 본문의 줄을 **창과 같은 규칙으로** 문구로 옮긴다 — 둘을 견줄 유일한 방법이다. */
  const requestLineTexts = (requests: RecordedRequest[]): string[] => {
    const body = issueRequests(requests)[0]?.body as {
      lines: { itemId: number; lotId: number; issueQty: number }[];
    };
    const itemNames: Record<number, string> = { 9301: ITEM_LABEL, 9302: ITEM_LABEL_B };
    const lotNames: Record<number, string> = {
      9601: 'LOT-2026-900010',
      9602: 'LOT-2026-900011',
    };

    return body.lines.map((line) =>
      dialogLine(
        itemNames[line.itemId] ?? '',
        lotNames[line.lotId] ?? '',
        t.lineTable.returnQtyPair(line.issueQty, UOM_LABEL),
      ),
    );
  };

  /*
   * **U60** — 창을 고른 줄이 아니라 표의 전 줄에서 만들면, 고르지 않았는데 수량이 남은 줄이
   * **창에만** 뜬다. 사용자는 보내지 않을 것을 확인하게 된다.
   */
  it('고르지 않았는데 수량이 남은 줄은 창에도 요청에도 없다', async () => {
    const { requests, user } = await setupReadyToSubmit();

    /* 둘째 줄을 골라 수량을 친 뒤 **선택만 푼다** — 친 값은 그대로 남는다(승인된 동작). */
    await user.click(selectBox(2));
    await user.type(qtyBox(2), '5');
    await user.click(selectBox(2));

    expect(qtyBox(2)).toHaveValue('5');
    expect(selectBox(2)).not.toBeChecked();

    await openConfirm(user);

    /* 짝 방향 — 고른 줄은 창에 실제로 있다(아무것도 안 그려서 통과한 것이 아니다). */
    expect(dialogLineTexts()).toEqual([
      dialogLine(ITEM_LABEL, 'LOT-2026-900010', t.lineTable.returnQtyPair(30, UOM_LABEL)),
    ]);

    await confirmSubmit(user);

    await waitFor(() => {
      expect(issueRequests(requests)).toHaveLength(1);
    });

    const body = issueRequests(requests)[0]?.body as { lines: { lotId: number }[] };

    expect(body.lines.map((line) => line.lotId)).toEqual([9601]);
  });

  /*
   * **창과 요청을 직접 견준다.** 한쪽만 재면 둘이 함께 틀어졌을 때 아무도 울지 않는다 —
   * 줄이 여럿이고 이름을 못 푼 줄이 섞인 상태로 잰다.
   */
  it('창이 보인 줄과 요청에 실린 줄이 차례까지 같다', async () => {
    const { requests, user } = await setupReadyToSubmit();

    /* 둘째 줄(품목 이름을 못 푸는 줄)을 더 고른다 — 표기 갈래가 섞여야 대조가 헐겁지 않다. */
    await user.click(selectBox(2));
    await user.type(qtyBox(2), '5');

    await openConfirm(user);

    const shown = dialogLineTexts();

    expect(shown).toHaveLength(2);

    await confirmSubmit(user);

    await waitFor(() => {
      expect(issueRequests(requests)).toHaveLength(1);
    });

    expect(requestLineTexts(requests)).toEqual(shown);
  });
});

/**
 * **서버가 준 필드 오류가 그 칸에 붙는다**(C51의 인라인 쪽 절반).
 *
 * `validation.ts`가 「어느 이름을 담고 어느 이름을 담지 않는가」를 길게 정해 둔 자리이며,
 * 그 목록이 **비면 오류가 전부 배너로 올라간다** — 화면은 「무엇이 잘못됐다」만 알고
 * **어느 칸이 잘못됐는지**는 말하지 못한다. 담는 쪽과 비우는 쪽을 함께 잰다.
 */
describe('SupplierReturnScreen — 서버 필드 오류의 자리', () => {
  const failWithFieldError = async (
    field: string,
    message: string,
  ): Promise<ReturnType<typeof renderScreen>> => {
    const rendered = await setupReadyToSubmit(
      allRoutes([
        failingPostRoute(400, {
          errors: [{ scope: 'field', field, code: 'INVALID', message }],
        }),
      ]),
    );

    await openConfirm(rendered.user);
    await confirmSubmit(rendered.user);
    await screen.findByText(message);

    return rendered;
  };

  /* **U44** — 목록이 비면 이 오류가 배너로 올라가 그 칸이 무엇인지 화면에서 읽을 수 없다. */
  it('반품 사유 오류가 그 선택칸에 붙는다', async () => {
    await failWithFieldError('reasonCode', '합성 사유 오류');

    expect(screen.getByRole('combobox', { name: t.fields.reason })).toHaveAccessibleDescription(
      expect.stringContaining('합성 사유 오류'),
    );
  });

  it('공급사 오류가 그 선택칸에 붙는다', async () => {
    await failWithFieldError('destinationId', '합성 공급사 오류');

    expect(screen.getByRole('combobox', { name: t.fields.supplier })).toHaveAccessibleDescription(
      expect.stringContaining('합성 공급사 오류'),
    );
  });

  /* 날짜와 시각은 **한 값**이라 그 오류를 두 칸이 함께 가리킨다. */
  it('출고 일시 오류를 날짜 칸과 시각 칸이 함께 가리킨다', async () => {
    await failWithFieldError('issuedAt', '합성 일시 오류');

    expect(screen.getByLabelText(t.fields.issuedTime)).toHaveAccessibleDescription(
      expect.stringContaining('합성 일시 오류'),
    );
    expect(screen.getByLabelText(t.fields.issuedDate)).toHaveAccessibleDescription(
      expect.stringContaining('합성 일시 오류'),
    );
  });

  /*
   * **배너 정리 effect가 지키는 실질** — 서버가 준 **인라인 필드 오류**도 자기 대상보다 오래
   * 살지 않는다.
   *
   * 배너 자체는 읽는 자리에서도 매여 있지만(늦게 도착한 실패를 거르는 겹), 필드 오류는 폼으로
   * 흘러 들어가 **그 칸에 붙은 채** 남는다 — 전표 A의 「이 사유는 쓸 수 없습니다」가 전표 B의
   * 사유 칸에 서면 사용자는 고르지도 않은 값이 거절된 것으로 읽는다.
   */
  it('전표를 옮기면 서버가 준 필드 오류도 사라진다', async () => {
    const { user } = await failWithFieldError('reasonCode', '합성 사유 오류');

    /* 짝 방향 — 옮기기 전에는 그 칸에 실제로 붙어 있었다. */
    expect(screen.getByRole('combobox', { name: t.fields.reason })).toHaveAccessibleDescription(
      expect.stringContaining('합성 사유 오류'),
    );

    await user.click(screen.getByRole('button', { name: t.actions.selectRow('GR-2026-900002') }));

    await waitFor(() => {
      expect(currentLocation()).toContain('gr=9002');
    });

    expect(screen.queryByText('합성 사유 오류')).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: t.fields.reason })).not.toHaveAccessibleDescription(
      expect.stringContaining('합성 사유 오류'),
    );
  });

  /*
   * **정리 effect가 필드 오류 쪽에서도 비등가임을 못 박는다**(배너 쪽 R3-7의 짝).
   *
   * 읽는 자리 매임만 있으면 대상을 떠난 동안에는 가려지지만 **되돌아오는 순간 되살아난다** —
   * 이미 수명을 다한 거절 사유가 그 칸에 다시 붙고 사용자는 방금 일어난 일로 읽는다.
   */
  it('대상을 떠났다가 되돌아와도 앞 필드 오류가 되살아나지 않는다', async () => {
    const { user } = await failWithFieldError('reasonCode', '합성 사유 오류');

    await user.click(screen.getByRole('button', { name: t.actions.selectRow('GR-2026-900002') }));

    await waitFor(() => {
      expect(currentLocation()).toContain('gr=9002');
    });

    await user.click(screen.getByRole('button', { name: t.actions.selectRow('GR-2026-900001') }));
    await screen.findAllByText(ITEM_CODE);

    /* 짝 방향 — 되돌아온 것이 실제로 그 전표다. */
    expect(currentLocation()).toContain('gr=9001');
    expect(screen.queryByText('합성 사유 오류')).not.toBeInTheDocument();
  });

  /*
   * **짝 방향** — 화면에 칸이 없는 이름의 오류는 **배너로 올라간다.** 인라인으로 흘려보내면
   * 어디에도 표시되지 않는 오류가 된다(그래서 목록에 담지 않는다).
   */
  it('화면에 칸이 없는 필드의 오류는 배너로 올라간다', async () => {
    await failWithFieldError('sourceWarehouseId', '합성 창고 오류');

    /* 어느 입력칸도 이 오류를 가리키지 않는다 — 그런데도 화면에는 보인다. */
    for (const control of screen.getAllByRole('combobox')) {
      expect(control).not.toHaveAccessibleDescription(expect.stringContaining('합성 창고 오류'));
    }

    expect(screen.getByText('합성 창고 오류')).toBeInTheDocument();
  });
});

/**
 * **전송 중 주소가 바뀌는 셋째 길** — 뒤로가기·앞으로가기·주소 직접 편집.
 *
 * 잠금 두 겹(컨트롤 `disabled` · 핸들러 가드)은 이 길에 닿지 않는다. **잠글 수 없는 길**이므로
 * 막는 방법은 하나뿐이다 — **도착한 응답을 그 요청이 겨눈 전표에 매다는 것.** 매달지 않으면
 * 전표 A의 결과·거절 사유가 **전표 B 위에** 서고, 유지돼야 할 반품 정보 초안이 지워진다.
 */
describe('SupplierReturnScreen — 전송 중 주소가 바뀌면', () => {
  /** 전송 중에 9001 → 9002로 주소를 옮긴 상태까지 간다. 응답은 아직 붙잡혀 있다. */
  const navigateWhileSending = async (
    routes: StubRoute[],
  ): Promise<ReturnType<typeof renderScreen>> => {
    const rendered = await setupReadyToSubmit(routes, '?gr=9001', 'gr=9002', [ISSUES_PATH]);

    await openConfirm(rendered.user);
    await confirmSubmit(rendered.user);

    await waitFor(() => {
      expect(issueRequests(rendered.requests)).toHaveLength(1);
    });

    await rendered.user.click(screen.getByRole('button', { name: '주소 이동' }));

    await waitFor(() => {
      expect(currentLocation()).toContain('gr=9002');
    });

    /* 응답이 오기 전에는 어느 쪽도 서 있지 않다 — 뒤 단언이 늘 참이 되지 않게 먼저 못 박는다. */
    expect(screen.queryByRole('status', { name: t.result.label })).not.toBeInTheDocument();

    return rendered;
  };

  /*
   * **R3-1 성공 갈래** — 9001의 결과가 9002 화면에 서면 사용자는 방금 고른 전표를 방금
   * 만든 것으로 읽는다.
   */
  it('늦게 도착한 성공 결과가 다른 전표 위에 서지 않는다', async () => {
    const { requests, release, user } = await navigateWhileSending(allRoutes());

    release();

    /* 무효화가 도는 것이 응답이 처리됐다는 신호다 — 그 뒤에 본다. */
    await waitFor(() => {
      expect(requestsTo(requests, LIST_PATH).length).toBeGreaterThan(1);
    });

    expect(screen.queryByRole('status', { name: t.result.label })).not.toBeInTheDocument();
    expect(screen.queryByText('GI-2026-950001')).not.toBeInTheDocument();

    /*
     * **유지돼야 할 초안이 살아 있다**(수명 표 1~5행 · 정정 4). 늦게 도착한 성공이 초안을
     * 비우면 그 결정이 이 경로에서만 조용히 깨진다.
     */
    expect(screen.getByRole('combobox', { name: t.fields.supplier })).toHaveTextContent(
      PARTNER_LABEL,
    );
    expect(screen.getByLabelText(t.fields.issuedTime)).toHaveValue('09:12');

    /* 초안이 남았으니 버릴 수단도 열려 있다. */
    await waitFor(() => {
      expect(discardButton()).not.toBeDisabled();
    });

    /* 되돌아가도 남의 결과가 되살아나지 않는다 — 그 반품의 결과를 볼 자리는 이미 없다. */
    await user.click(screen.getByRole('button', { name: t.actions.selectRow('GR-2026-900001') }));
    await screen.findAllByText(ITEM_CODE);

    expect(screen.queryByRole('status', { name: t.result.label })).not.toBeInTheDocument();
  });

  /*
   * **R3-1 실패 갈래** — 코드가 배너 매임의 근거로 든 문장이 바로 이 화면이다:
   * 「전표 A의 **「권한이 없습니다」**가 전표 B의 라인 표 위에 서면 사용자는 B도 막힌 것으로 읽는다」.
   */
  it('늦게 도착한 실패 배너가 다른 전표 위에 서지 않는다', async () => {
    const { release } = await navigateWhileSending(allRoutes([failingPostRoute(403)]));

    release();

    /* 전송이 끝나 잠금이 풀리는 것이 응답이 처리됐다는 신호다. */
    await waitFor(() => {
      expect(discardButton()).not.toBeDisabled();
    });

    expect(screen.queryByText(messages.httpError.forbidden)).not.toBeInTheDocument();
    expect(screen.queryByText(t.notes.submitRecheck)).not.toBeInTheDocument();
  });

  /*
   * **R3-6** — 실패는 채널이 둘이다: 배너와 **그 칸에 붙는 인라인 필드 오류.** 400이 전부
   * 인라인으로 소화되면 배너는 아예 서지 않으므로, 배너만 매달면 **인라인 쪽이 그대로 샌다** —
   * 9001의 「이 사유는 쓸 수 없습니다」가 9002의 사유 칸에 붙고 접근 이름까지 이어진다.
   */
  it('늦게 도착한 인라인 필드 오류가 다른 전표의 칸에 붙지 않는다', async () => {
    const { release } = await navigateWhileSending(
      allRoutes([
        failingPostRoute(400, {
          errors: [
            { scope: 'field', field: 'reasonCode', code: 'INVALID', message: '합성 사유 오류' },
          ],
        }),
      ]),
    );

    release();

    await waitFor(() => {
      expect(discardButton()).not.toBeDisabled();
    });

    expect(screen.queryByText('합성 사유 오류')).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: t.fields.reason })).not.toHaveAccessibleDescription(
      expect.stringContaining('합성 사유 오류'),
    );
  });

  /*
   * **R3-7** — 정리 effect가 **비등가임을 값으로 못 박는다.** 읽는 자리 매임만 있으면 대상을
   * 떠난 동안에는 가려지지만 **되돌아오는 순간 되살아난다** — 그 실패는 이미 화면에서 수명을
   * 다했는데 사용자는 방금 일어난 일로 읽는다.
   */
  it('대상을 떠났다가 되돌아와도 앞 실패가 되살아나지 않는다', async () => {
    const { user } = await setupReadyToSubmit(allRoutes([failingPostRoute(403)]), '?gr=9001');

    await openConfirm(user);
    await confirmSubmit(user);
    await screen.findByText(messages.httpError.forbidden);

    await user.click(screen.getByRole('button', { name: t.actions.selectRow('GR-2026-900002') }));

    await waitFor(() => {
      expect(currentLocation()).toContain('gr=9002');
    });

    expect(screen.queryByText(messages.httpError.forbidden)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.actions.selectRow('GR-2026-900001') }));
    await screen.findAllByText(ITEM_CODE);

    /* 짝 방향 — 되돌아온 것이 실제로 그 전표다(화면이 열려 있다). */
    expect(currentLocation()).toContain('gr=9001');
    expect(screen.queryByText(messages.httpError.forbidden)).not.toBeInTheDocument();
  });

  /*
   * **짝 방향** — 대상이 그대로면 결과가 선다. 늘 버리면 성공을 확인할 자리가 사라진다.
   */
  it('대상이 그대로면 늦게 도착한 결과가 선다', async () => {
    const { release, user } = await setupReadyToSubmit(allRoutes(), '?gr=9001', '', [ISSUES_PATH]);

    await openConfirm(user);
    await confirmSubmit(user);

    expect(screen.queryByRole('status', { name: t.result.label })).not.toBeInTheDocument();

    release();

    expect(await screen.findByRole('status', { name: t.result.label })).toBeInTheDocument();
    expect(screen.getByRole('status', { name: t.result.label })).toHaveTextContent(
      'GI-2026-950001',
    );
  });
});
