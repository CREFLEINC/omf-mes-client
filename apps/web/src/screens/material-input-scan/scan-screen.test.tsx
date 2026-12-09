import { messages } from '@omf-mes/i18n';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { setWorkerSession } from '../../patterns/worker-session';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../test/api-harness';
import {
  PopIdentityProvider,
  UNKNOWN_POP_IDENTITY,
  type PopIdentity,
} from '../../patterns/pop-identity';
import { lot, mold, receipt, receiptLineFixtures, WORK_ORDER_ID } from './fixtures';
import { MaterialInputScanScreen } from './screen';
import { PuToastHost } from '../../patterns/pop-uniform';
import { popGateDeniedText, popGateUnidentifiedText } from '../../patterns/pop-process-gate';

const DENIED_TEXT = popGateDeniedText({ processName: null }, 'canInputMaterial');

const t = messages.materialInputScan;

/*
 * 화면을 떠날 때 미전송 투입은 저장된 큐에 남는다(PI-27). 앞 시험이 남긴 큐가 다음 시험에서
 * 나가지 않게, 시험마다 비우고 시작한다.
 */
beforeEach(() => {
  globalThis.localStorage.clear();
});
const UNIDENTIFIED_TEXT = popGateUnidentifiedText(t.confirm.reasons.unidentified, null);

/**
 * 담은 자재 목록. 화면에 목록이 여럿이라 이름으로 집는다.
 *
 * ⚠ **LOT 번호로 찾을 때는 이 범위 안에서 찾는다.** 같은 화면의 수령 표도 이제 같은 LOT 번호를
 *   내므로(D9), 화면 전체에서 찾으면 두 자리가 함께 걸린다.
 */
const scannedList = (): HTMLElement => screen.getByRole('list', { name: t.scanned.materialsLabel });

/**
 * 그 LOT이 스캔으로 담겨 있는가(기록 전, 「투입 중」 칩). 자재 목록에는 불출된 LOT도 서 있으므로 줄이
 * 있는지가 아니라 그 줄의 진행 칩을 본다.
 */
const scannedHas = (lotNo: string): boolean => {
  const list = screen.queryByRole('list', { name: t.scanned.materialsLabel });
  if (list === null) return false;

  const row = within(list)
    .queryAllByRole('listitem')
    .find((item) => within(item).queryByText(lotNo) !== null);

  return row !== undefined && within(row).queryByText(t.scanned.pendingMark) !== null;
};

/** 투입 수량 편집 영역(고른 LOT의 상세). */
const editor = (): HTMLElement =>
  within(screen.getByRole('list', { name: t.scanned.materialsLabel })).getByRole('button', {
    pressed: true,
  });

const ROUTE = `/pop/material-input?workOrderId=${String(WORK_ORDER_ID)}`;
const RECEIPTS_PATH = '/logistics/shopfloor-receipts';
const LOTS_PATH = '/trace/lots';
const MOLDS_PATH = '/mdm/molds';
const CODE_VALUES_PATH = '/mdm/code-values';
const TERMINAL_ID = 7901;
const PROCESS_ID = 7902;
const TERMINAL_PROCESSES_PATH = `/mdm/terminals/${String(TERMINAL_ID)}/processes`;

const WORKER_NO = 'SAMPLE-W-0001';

/** 셸이 단말·공정·사번을 채워 준 상태 — 게이팅이 판정할 수 있고 귀속도 갖춰졌다. */
const GATED: PopIdentity = {
  terminalId: TERMINAL_ID,
  processes: [{ processId: PROCESS_ID }],
  equipment: null,
  workerNo: WORKER_NO,
};

/** 이 단말·공정에서 자재 투입이 열려 있는가. */
const gateRoute = (canInputMaterial: boolean): StubRoute => ({
  match: (request) => isGet(request, TERMINAL_PROCESSES_PATH),
  respond: () => jsonResponse({ items: [{ processId: PROCESS_ID, canInputMaterial }] }),
});

const isGet = (request: Request, pathname: string): boolean =>
  request.method === 'GET' && new URL(request.url).pathname === pathname;

/** 상태 표시명 — 계약이 정한 코드 그룹으로 온다. 갈래를 재는 테스트가 아니면 늘 같은 답을 준다. */
const codeValuesRoute = (): StubRoute => ({
  match: (request) => isGet(request, CODE_VALUES_PATH),
  respond: () =>
    jsonResponse({
      items: [
        {
          codeValueId: 7501,
          codeGroupId: 7500,
          code: 'NORMAL',
          codeName: '정상',
          displayOrder: 1,
          isActive: true,
        },
        {
          codeValueId: 7502,
          codeGroupId: 7500,
          code: 'INSPECTION_PENDING',
          codeName: '검사 대기',
          displayOrder: 2,
          isActive: true,
        },
      ],
      page: { page: 1, size: 50, total: 2 },
    }),
});

/** 수령 대조 구획은 이 감지기의 관심사가 아니다 — 늘 같은 답을 주고 비켜 둔다. */
const receiptRoutes = (): StubRoute[] => [
  codeValuesRoute(),
  {
    match: (request) => isGet(request, RECEIPTS_PATH),
    respond: () => jsonResponse({ items: [receipt()], page: { page: 1, size: 50, total: 1 } }),
  },
  {
    match: (request) => isGet(request, `${RECEIPTS_PATH}/7001`),
    respond: () => jsonResponse({ shopfloorReceipt: receipt(), lines: receiptLineFixtures }),
  },
];

const listBody = (items: unknown[]) => ({
  items,
  page: { page: 1, size: 50, total: items.length },
});

/** 이 요청이 정확 일치(`lotNo`) 축인가. 아니면 부분 검색(`q`) 축이다. */
const isExactLotQuery = (request: Request): boolean =>
  new URL(request.url).searchParams.has('lotNo');

/**
 * 자재LOT 조회 두 축을 한 라우트로 세운다.
 *
 * 정확 일치 축은 **계약이 0·1건을 보장**하므로 첫 건만 낸다 — 스텁이 그 약속을 어기면
 * 감지기가 있을 수 없는 상태를 재게 된다.
 */
const lotsRoute = (items: unknown[]): StubRoute => ({
  match: (request) => isGet(request, LOTS_PATH),
  respond: (request) =>
    jsonResponse(listBody(isExactLotQuery(request) ? items.slice(0, 1) : items)),
});

/**
 * 정확 일치는 비었고 부분 검색에만 결과가 있는 상태 — **외부 식별자 스캔**이다.
 *
 * 여러 건이 걸릴 수 있는 축은 여기뿐이라(omf-mes#254 회신 ①), 모호함을 재는 감지기는
 * 이 라우트를 쓴다.
 */
const partialOnlyLotsRoute = (items: unknown[]): StubRoute => ({
  match: (request) => isGet(request, LOTS_PATH),
  respond: (request) => jsonResponse(listBody(isExactLotQuery(request) ? [] : items)),
});

const moldsRoute = (items: unknown[]): StubRoute => ({
  match: (request) => isGet(request, MOLDS_PATH),
  respond: () => jsonResponse(listBody(items)),
});

interface RecordedRequest {
  method: string;
  url: URL;
}

/**
 * 기본은 단말을 모르지만 사번은 있는 상태다. 사번이 없으면 화면이 투입을 받지 않으므로(PI-17) 스캔을
 * 재는 감지기는 사번을 갖고 시작한다. 사번 없는 갈래는 따로 잰다.
 */
const renderScreen = (
  routes: StubRoute[],
  identity: PopIdentity = { ...UNKNOWN_POP_IDENTITY, workerNo: WORKER_NO },
) => {
  const requests: RecordedRequest[] = [];
  const stub = createStubFetch([...receiptRoutes(), ...routes]);
  const fetch: StubFetch = async (request) => {
    requests.push({ method: request.method, url: new URL(request.url) });

    return stub(request);
  };

  const view = renderWithProviders(
    <PopIdentityProvider value={identity}>
      <>
        <PuToastHost />
        <MaterialInputScanScreen />
      </>
    </PopIdentityProvider>,
    { fetch, route: ROUTE },
  );

  return { ...view, requests };
};

/** 스캔 칸에 코드를 넣고 Enter로 확정한다 — 스캐너가 하는 것과 같은 순서다. */
const scanCode = async (user: ReturnType<typeof userEvent.setup>, code: string): Promise<void> => {
  const field = screen.getByLabelText(t.scan.label);

  await user.type(field, `${code}{Enter}`);
};

describe('MaterialInputScanScreen — 스캔', () => {
  /*
   * ⭐ **정확 일치를 먼저 묻는다**(omf-mes#254 회신 ①). 부분 검색만으로 집으면 여러 건 중
   * 하나를 화면이 임의로 고르게 되고, 다른 범위의 LOT을 잘못 가리켜도 오류가 나지 않는다.
   */
  it('읽은 코드로 자재LOT을 찾아 담는다 — 정확 일치를 먼저 묻는다', async () => {
    const user = userEvent.setup();
    const { requests } = renderScreen([lotsRoute([lot()])]);

    await scanCode(user, 'SAMPLE-LOT-0001');

    expect(await screen.findByText(t.scan.outcomes.material('예시 자재 A를'))).toBeTruthy();

    const lotRequest = requests.find((request) => request.url.pathname === LOTS_PATH);
    expect(lotRequest?.url.searchParams.get('lotNo')).toBe('SAMPLE-LOT-0001');
  });

  /*
   * ⭐ **Enter 를 붙이지 않는 스캐너도 한 번에 담긴다**(omf-all-around#35). 스캐너 속도로 들어온
   *    글자가 멈추면 보낸다 — 실기에서 LOT 을 읽고 Enter 를 한 번 더 쳐야 담겼다.
   */
  it('Enter 없이 스캐너 속도로 들어온 코드도 멈추면 담는다', async () => {
    renderScreen([lotsRoute([lot()])]);
    const field = screen.getByLabelText(t.scan.label);
    const code = 'SAMPLE-LOT-0001';

    for (let length = 1; length <= code.length; length += 1) {
      fireEvent.change(field, { target: { value: code.slice(0, length) } });
    }

    expect(await screen.findByText(t.scan.outcomes.material('예시 자재 A를'))).toBeTruthy();
  });

  /*
   * ⛔ **정확 일치로 집었으면 부분 검색을 하지 않는다.** 이어서 물으면 같은 스캔 하나가 축을
   * 둘 타고, 뒤 축이 다른 LOT을 물어 오면 무엇이 정본인지 정할 근거가 없어진다.
   */
  it('정확 일치로 집으면 부분 검색을 잇지 않는다', async () => {
    const user = userEvent.setup();
    const { requests } = renderScreen([lotsRoute([lot()])]);

    await scanCode(user, 'SAMPLE-LOT-0001');
    await screen.findByText(t.scan.outcomes.material('예시 자재 A를'));

    const lotRequests = requests.filter((request) => request.url.pathname === LOTS_PATH);
    expect(lotRequests).toHaveLength(1);
    expect(lotRequests[0]?.url.searchParams.has('q')).toBe(false);
  });

  /*
   * 정확 일치가 비면 외부 식별자를 훑는다 — 그 축을 지우면 **자재LOT 번호가 아닌 코드가
   * 붙은 자재는 통째로 스캔되지 않는다.**
   */
  it('정확 일치가 비면 부분 검색으로 외부 식별자를 훑는다', async () => {
    const user = userEvent.setup();
    const { requests } = renderScreen([partialOnlyLotsRoute([lot()])]);

    await scanCode(user, 'SAMPLE-EXT-0001');

    expect(await screen.findByText(t.scan.outcomes.material('예시 자재 A를'))).toBeTruthy();

    const lotRequests = requests.filter((request) => request.url.pathname === LOTS_PATH);
    expect(lotRequests.map((request) => request.url.searchParams.has('lotNo'))).toEqual([
      true,
      false,
    ]);
  });

  /*
   * ⛔ **스캔값을 건드리지 않는다.** 대소문자 규칙이 계약에 아직 없다(#254 물음 ② — 미결).
   * 화면이 올리거나 내리면 화면이 서버 규칙을 정한 것이 되고, 서버가 반대로 정하면 조용히
   * 어긋난다.
   */
  it('읽은 값의 대소문자를 바꾸지 않는다', async () => {
    const user = userEvent.setup();
    const { requests } = renderScreen([lotsRoute([]), moldsRoute([])]);

    await scanCode(user, 'sample-Lot-0001');
    await screen.findByText(t.scan.outcomes.notFound('sample-Lot-0001'));

    const lotRequest = requests.find((request) => request.url.pathname === LOTS_PATH);
    expect(lotRequest?.url.searchParams.get('lotNo')).toBe('sample-Lot-0001');
  });

  /*
   * 칸이 하나라(스펙 §3) 무엇을 읽었는지 화면이 미리 모른다. 자재에서 못 찾으면 금형을 본다.
   */
  it('자재에서 못 찾으면 금형을 찾는다', async () => {
    const user = userEvent.setup();
    const { requests } = renderScreen([lotsRoute([]), moldsRoute([mold()])]);

    await scanCode(user, 'SAMPLE-MLD-01');

    expect(await screen.findByText(t.scan.outcomes.mold('합성 금형 가를'))).toBeTruthy();
    expect(requests.some((request) => request.url.pathname === MOLDS_PATH)).toBe(true);
  });

  /* 자재에서 찾았으면 금형까지 물을 이유가 없다 — 현장 단말에서 요청 하나가 곧 대기 시간이다. */
  it('자재에서 찾았으면 금형은 묻지 않는다', async () => {
    const user = userEvent.setup();
    const { requests } = renderScreen([lotsRoute([lot()]), moldsRoute([mold()])]);

    await scanCode(user, 'SAMPLE-LOT-0001');
    await screen.findByText(t.scan.outcomes.material('예시 자재 A를'));

    expect(requests.some((request) => request.url.pathname === MOLDS_PATH)).toBe(false);
  });

  /*
   * **읽은 것과 찾은 것은 다를 수 있다.** 계약의 검색은 LOT 번호의 일부와 외부 식별자에도
   * 걸리므로, 짧은 코드를 읽어도 전혀 다른 번호가 돌아올 수 있다. 화면은 **찾은 쪽**을 말한다 —
   * 담기는 것이 그것이기 때문이다.
   *
   * ⚠ **읽은 코드는 더 이상 함께 보이지 않는다**(사용자 지시 · 설계에 그 지시가 없다). 그래서
   * 짧은 코드가 엉뚱한 LOT 에 걸린 경우 작업자는 «자기가 읽지 않은 번호»를 보게 되고, 왜 그런지
   * 화면만으로는 알 수 없다. 되돌리려면 `scan-field.tsx` 의 결과 줄에 한 조각을 더하면 된다.
   */
  it('읽은 코드와 찾은 LOT이 달라도 찾은 LOT을 말한다', async () => {
    const user = userEvent.setup();
    renderScreen([lotsRoute([lot()])]);

    await scanCode(user, '123');

    expect(await screen.findByText(t.scan.outcomes.material('예시 자재 A를'))).toBeTruthy();
    /* 읽은 코드는 결과 줄에 남지 않는다. */
    expect(screen.queryByText(/123/)).toBeNull();
  });

  /*
   * ⭐ 같은 LOT을 두 번 읽는 것은 현장에서 흔하다. 줄을 늘리면 **같은 자재가 두 번 투입된
   * 것처럼 보이고**, 그 오해가 계보로 넘어간다.
   */
  it('같은 LOT을 두 번 읽어도 줄이 늘지 않는다', async () => {
    const user = userEvent.setup();
    renderScreen([lotsRoute([lot()])]);

    await scanCode(user, 'SAMPLE-LOT-0001');
    await screen.findByText(t.scan.outcomes.material('예시 자재 A를'));

    await scanCode(user, 'SAMPLE-LOT-0001');

    expect(await screen.findByText(t.scan.outcomes.duplicate('예시 자재 A는'))).toBeTruthy();
    expect(within(scannedList()).getAllByText('SAMPLE-LOT-0001')).toHaveLength(1);
  });

  /* 현재 LOT은 하나다(PG-25). 담긴 LOT을 다시 읽으면 편집 영역이 그 LOT으로 옮긴다. */
  it('이미 담긴 LOT을 다시 읽으면 그 LOT을 편집 영역에 연다', async () => {
    const user = userEvent.setup();
    const lots = [lot(), lot({ lotId: 7302, lotNo: 'SAMPLE-LOT-0002' })];
    renderScreen([
      {
        match: (request) => isGet(request, LOTS_PATH),
        respond: (request) => {
          const lotNo = new URL(request.url).searchParams.get('lotNo');

          return jsonResponse(listBody(lots.filter((one) => one.lotNo === lotNo)));
        },
      },
    ]);

    await scanCode(user, 'SAMPLE-LOT-0001');
    await screen.findByText(t.scan.outcomes.material('예시 자재 A를'));
    await scanCode(user, 'SAMPLE-LOT-0002');
    await within(editor()).findByText('예시 자재 B (SAMPLE-MAT-B)');

    await scanCode(user, 'SAMPLE-LOT-0001');

    expect(await within(editor()).findByText('예시 자재 A (SAMPLE-MAT-A)')).toBeTruthy();
  });

  /*
   * ⭐ 여러 건이 걸리면 **화면이 고르지 않는다.** 고를 근거가 없고, 틀리면 다른 자재가
   * 계보에 들어간다 — 되돌릴 수 없는 기록이다.
   */
  it('여러 건이 걸리면 담지 않고 다시 읽으라고 말한다', async () => {
    const user = userEvent.setup();
    renderScreen([partialOnlyLotsRoute([lot(), lot({ lotId: 7302, lotNo: 'SAMPLE-LOT-0002' })])]);

    await scanCode(user, 'SAMPLE-LOT');

    expect(await screen.findByText(t.scan.outcomes.ambiguous(2))).toBeTruthy();
    expect(scannedHas('SAMPLE-LOT-0001')).toBe(false);
    expect(scannedHas('SAMPLE-LOT-0002')).toBe(false);
  });

  it('어디에서도 못 찾으면 그 사실을 말한다', async () => {
    const user = userEvent.setup();
    renderScreen([lotsRoute([]), moldsRoute([])]);

    await scanCode(user, 'SAMPLE-X');

    expect(await screen.findByText(t.scan.outcomes.notFound('SAMPLE-X'))).toBeTruthy();
    expect(screen.queryByText(t.scanned.pendingMark)).toBeNull();
  });

  it('조회가 실패하면 실패로 말한다 — 「못 찾았다」로 뭉뚱그리지 않는다', async () => {
    const user = userEvent.setup();
    renderScreen([
      {
        match: (request) => isGet(request, LOTS_PATH),
        respond: () =>
          jsonResponse(
            { errors: [{ scope: 'screen', code: 'X', message: '합성 실패' }] },
            { status: 500 },
          ),
      },
    ]);

    await scanCode(user, 'SAMPLE-LOT-0001');

    expect(await screen.findByText(t.scan.outcomes.failed)).toBeTruthy();
    expect(screen.queryByText(t.scan.outcomes.notFound('SAMPLE-LOT-0001'))).toBeNull();
  });

  /*
   * ⭐ 작업자는 화면을 보지 않고 연달아 읽는다. 조회 뒤 포커스가 돌아오지 않으면 다음 스캔이
   * **아무 데도 들어가지 않고 사라진다** — 읽었다고 믿고 넘어간다.
   */
  it('읽고 나면 칸이 비워지고 포커스가 돌아온다', async () => {
    const user = userEvent.setup();
    renderScreen([lotsRoute([lot()])]);

    const field = screen.getByLabelText(t.scan.label);

    /*
     * ⚠ **Enter 로 보낸다** — 화면에 [읽기] 단추가 없어졌다(설계 §3 도면). 그래서 포커스가
     *   칸에 남은 채로 보내지고, 「되돌린다」는 장치를 떼어내도 이 줄만으로는 걸리지 않는다.
     *   포커스를 «옮겨 오는» 것은 아래 「직접 입력」 감지기가 따로 잰다.
     */
    await user.type(field, 'SAMPLE-LOT-0001{Enter}');

    await screen.findByText(t.scan.outcomes.material('예시 자재 A를'));

    await waitFor(() => {
      expect(document.activeElement).toBe(field);
    });
    expect((field as HTMLInputElement).value).toBe('');
  });

  /* 화면에 들어오자마자 읽을 수 있어야 한다 — 작업자가 칸을 눌러 줄 손이 비어 있지 않다. */
  it('들어오면 스캔 칸에 포커스가 있다', () => {
    renderScreen([lotsRoute([lot()])]);

    expect(document.activeElement).toBe(screen.getByLabelText(t.scan.label));
  });

  /*
   * ⭐ **느린 조회 경로다.** 조회가 도는 동안에도 칸은 살아 있어야 한다 — 잠그면 그 순간
   * 포커스가 떠나고, 되돌려 놓기 전에 읽힌 코드가 사라진다. 보내는 것만 잠근다.
   */
  it('조회가 도는 동안에도 칸을 잠그지 않는다', async () => {
    const user = userEvent.setup();

    let releaseLots = (): void => undefined;
    const lotsHeld = new Promise<void>((resolve) => {
      releaseLots = resolve;
    });

    /* 조회가 «떠난» 것을 여기서 잰다 — 진행 중을 말해 주던 [읽기] 단추가 없다. */
    let lotsReached = false;
    const stub = createStubFetch([...receiptRoutes(), lotsRoute([lot()])]);
    const fetch: StubFetch = async (request) => {
      if (isGet(request, LOTS_PATH)) {
        lotsReached = true;
        await lotsHeld;
      }

      return stub(request);
    };

    renderWithProviders(
      <PopIdentityProvider value={{ ...UNKNOWN_POP_IDENTITY, workerNo: WORKER_NO }}>
        <>
          <PuToastHost />
          <MaterialInputScanScreen />
        </>
      </PopIdentityProvider>,
      { fetch, route: ROUTE },
    );

    await user.type(screen.getByLabelText(t.scan.label), 'SAMPLE-LOT-0001{Enter}');

    await waitFor(() => {
      expect(lotsReached).toBe(true);
    });
    expect(screen.getByLabelText(t.scan.label)).toHaveProperty('disabled', false);
    expect(document.activeElement).toBe(screen.getByLabelText(t.scan.label));

    releaseLots();
    expect(await screen.findByText(t.scan.outcomes.material('예시 자재 A를'))).toBeTruthy();
  });

  /*
   * 조회가 도는 동안 같은 칸에서 한 번 더 보내도 요청이 겹쳐 나가지 않는다.
   *
   * 막는 것은 **제출 버튼의 잠금**이다 — Enter의 암묵 제출은 기본 제출 버튼이 잠겨 있으면
   * 일어나지 않는다. 핸들러 안의 진행 중 검사는 버튼을 지나지 않는 제출을 막는 둘째 겹이라
   * 이 경로에서는 떼어내도 결과가 같다(등가).
   *
   * ⚠ **그 스캔은 버려진다.** 이 회차가 택한 한계이며, 겹쳐 보낸 뒤 중복 판정이 앞 조회의
   * 후보 목록을 보고 이뤄지는 것보다는 낫다고 보았다 — 그쪽은 같은 자재를 두 줄로 담는다.
   */
  it('조회가 도는 동안 겹쳐 보내지 않는다', async () => {
    const user = userEvent.setup();

    let releaseLots = (): void => undefined;
    const lotsHeld = new Promise<void>((resolve) => {
      releaseLots = resolve;
    });

    const requests: RecordedRequest[] = [];
    const stub = createStubFetch([...receiptRoutes(), lotsRoute([lot()])]);
    const fetch: StubFetch = async (request) => {
      requests.push({ method: request.method, url: new URL(request.url) });
      if (isGet(request, LOTS_PATH)) await lotsHeld;

      return stub(request);
    };

    renderWithProviders(
      <PopIdentityProvider value={{ ...UNKNOWN_POP_IDENTITY, workerNo: WORKER_NO }}>
        <>
          <PuToastHost />
          <MaterialInputScanScreen />
        </>
      </PopIdentityProvider>,
      { fetch, route: ROUTE },
    );

    const field = screen.getByLabelText(t.scan.label);
    await user.type(field, 'SAMPLE-LOT-0001{Enter}');
    /* 첫 조회가 떠난 것을 확인하고서야 둘째를 보낸다 — 진행 중을 말해 주던 단추가 없다. */
    await waitFor(() => {
      expect(requests.filter((request) => request.url.pathname === LOTS_PATH)).toHaveLength(1);
    });

    await user.type(field, 'SAMPLE-LOT-0002{Enter}');

    expect(requests.filter((request) => request.url.pathname === LOTS_PATH)).toHaveLength(1);

    releaseLots();
    await screen.findByText(t.scan.outcomes.material('예시 자재 A를'));
  });

  /*
   * ⭐ **조회가 도는 동안에도 「빼기」는 잠기지 않는다** — 그래서 이 순서가 실제로 일어난다.
   *
   * 담을 때 그 순간의 후보 목록을 통째로 덮어쓰면, 조회 사이에 뺀 자재가 **응답이 도착하는
   * 순간 되살아난다.** 작업자는 분명히 뺐는데 목록에 남고, 그대로 확정하면 빼려던 자재가
   * 계보에 들어간다 — 되돌릴 수 없는 기록이다.
   */
  it('조회 중에 뺀 자재는 응답이 와도 되살아나지 않는다', async () => {
    const user = userEvent.setup();

    let releaseSecond = (): void => undefined;
    const secondHeld = new Promise<void>((resolve) => {
      releaseSecond = resolve;
    });

    let lotCalls = 0;
    const stub = createStubFetch([...receiptRoutes(), lotsRoute([lot()])]);
    const fetch: StubFetch = async (request) => {
      if (isGet(request, LOTS_PATH)) {
        lotCalls += 1;
        if (lotCalls === 1) {
          return jsonResponse({ items: [lot()], page: { page: 1, size: 50, total: 1 } });
        }

        await secondHeld;

        return jsonResponse({
          items: [lot({ lotId: 7302, lotNo: 'SAMPLE-LOT-0002' })],
          page: { page: 1, size: 50, total: 1 },
        });
      }

      return stub(request);
    };

    renderWithProviders(
      <PopIdentityProvider value={{ ...UNKNOWN_POP_IDENTITY, workerNo: WORKER_NO }}>
        <>
          <PuToastHost />
          <MaterialInputScanScreen />
        </>
      </PopIdentityProvider>,
      { fetch, route: ROUTE },
    );

    const field = screen.getByLabelText(t.scan.label);
    await user.type(field, 'SAMPLE-LOT-0001{Enter}');
    await screen.findByText(t.scan.outcomes.material('예시 자재 A를'));

    // 둘째 조회를 붙잡아 둔 채로 첫 자재를 뺀다.
    await user.type(field, 'SAMPLE-LOT-0002{Enter}');
    /* 둘째 조회가 떠난 것을 호출 수로 잰다 — 진행 중을 말해 주던 단추가 없다. */
    await waitFor(() => {
      expect(lotCalls).toBe(2);
    });

    await user.click(
      screen.getByRole('button', { name: t.scanned.removeMaterial('SAMPLE-LOT-0001') }),
    );
    expect(scannedHas('SAMPLE-LOT-0001')).toBe(false);

    releaseSecond();
    await screen.findByText(t.scan.outcomes.material('예시 자재 B를'));

    expect(scannedHas('SAMPLE-LOT-0001')).toBe(false);
    expect(scannedHas('SAMPLE-LOT-0002')).toBe(true);
  });

  it('빈 값으로는 조회하지 않는다', async () => {
    const user = userEvent.setup();
    const { requests } = renderScreen([lotsRoute([lot()])]);

    await user.type(screen.getByLabelText(t.scan.label), '   {Enter}');

    expect(requests.some((request) => request.url.pathname === LOTS_PATH)).toBe(false);
  });

  it('담은 자재를 다시 뺄 수 있다', async () => {
    const user = userEvent.setup();
    renderScreen([lotsRoute([lot()])]);

    await scanCode(user, 'SAMPLE-LOT-0001');
    await screen.findByText(t.scan.outcomes.material('예시 자재 A를'));

    expect(scannedHas('SAMPLE-LOT-0001')).toBe(true);

    await user.click(
      screen.getByRole('button', { name: t.scanned.removeMaterial('SAMPLE-LOT-0001') }),
    );

    await waitFor(() => {
      expect(scannedHas('SAMPLE-LOT-0001')).toBe(false);
    });
    /* 결과 줄이 방금 한 일(스캔 취소)을 말한다(PI-08). */
    expect(screen.getByText(t.scanned.removed('예시 자재 A'))).toBeTruthy();
  });
});

/**
 * 사번이 없으면 투입을 받지 않는다(사용자 화면 확인 결정 2026-10-23, PI-17). 들어오자마자 사번 입력
 * 창을 열고, 잠긴 동안 스캔 칸이나 목록을 누르면 다시 연다. 확인되면 같은 W/O에서 이어 간다.
 */
/*
 * 008 부분 출고 LOT 분할(omf-all-around#289 · tasks T027) — 부분 출고분은 분할 LOT(새 자재 LOT)이 되고 그 라벨은
 * 자재 LOT 라벨과 같은 양식이다(QR = LOT 번호). 이 화면은 바뀌지 않는다 — 분할 번호도 정확 일치로 담겨야 한다.
 *
 * ⭐ 분할 번호는 원래 번호와 앞 네 칸이 거의 같고(수량 칸만 다르다) 끝에 `-S1` 이 붙는다. 정확 일치가 아니면
 *    원래 LOT 과 섞인다 — 다른 수량의 LOT 이 계보에 들어간다.
 */
describe('MaterialInputScanScreen — 분할 LOT 번호 (008)', () => {
  /** 합성값 — 원래 LOT 1,000 EA 에서 300 을 부분 출고해 생긴 분할 LOT. */
  const ORIGINAL_LOT_NO = 'SYN-MAT-A|1000|261117|100330|0001';
  const SPLIT_LOT_NO = 'SYN-MAT-A|300|261117|100330|0001-S1';
  const original = lot({ lotId: 7311, lotNo: ORIGINAL_LOT_NO, initialQty: 1000 });
  const split = lot({ lotId: 7312, lotNo: SPLIT_LOT_NO, initialQty: 300 });

  /** 정확 일치 축은 번호가 같은 LOT 만 낸다. 부분 검색 축은 걸리는 것을 다 낸다(둘이 섞일 수 있는 축). */
  const exactLotsRoute = (lots: { lotNo: string }[]): StubRoute => ({
    match: (request) => isGet(request, LOTS_PATH),
    respond: (request) => {
      const params = new URL(request.url).searchParams;
      const lotNo = params.get('lotNo');
      const q = params.get('q') ?? '';

      return jsonResponse(
        listBody(
          lotNo === null
            ? lots.filter((one) => one.lotNo.includes(q))
            : lots.filter((one) => one.lotNo === lotNo),
        ),
      );
    },
  });

  const lotQueries = (requests: RecordedRequest[]): (string | null)[] =>
    requests
      .filter((request) => request.method === 'GET' && request.url.pathname === LOTS_PATH)
      .map(
        (request) =>
          request.url.searchParams.get('lotNo') ?? `q=${request.url.searchParams.get('q') ?? ''}`,
      );

  it('US3-3 분할 LOT 번호(`|`·`-S1`)를 정확 일치로 찾아 분할 LOT 을 담는다', async () => {
    const user = userEvent.setup();
    const { requests } = renderScreen([exactLotsRoute([original, split]), moldsRoute([])]);

    await scanCode(user, SPLIT_LOT_NO);

    await waitFor(() => {
      expect(scannedHas(SPLIT_LOT_NO)).toBe(true);
    });
    expect(scannedHas(ORIGINAL_LOT_NO)).toBe(false);
    /* 읽은 번호를 그대로 정확 일치로 묻고, 찾았으니 부분 검색·금형으로 넘어가지 않는다. */
    expect(lotQueries(requests)).toEqual([SPLIT_LOT_NO]);
  });

  it('US3-4 원래 LOT 라벨을 읽으면 원래 LOT 이 담긴다 — 분할 LOT 과 섞이지 않는다', async () => {
    const user = userEvent.setup();
    const { requests } = renderScreen([exactLotsRoute([original, split]), moldsRoute([])]);

    await scanCode(user, ORIGINAL_LOT_NO);

    await waitFor(() => {
      expect(scannedHas(ORIGINAL_LOT_NO)).toBe(true);
    });
    expect(scannedHas(SPLIT_LOT_NO)).toBe(false);

    /* 이어서 분할 LOT 을 읽으면 «다른 LOT» 이다 — 중복으로 막지 않고 따로 담는다. */
    await scanCode(user, SPLIT_LOT_NO);

    await waitFor(() => {
      expect(scannedHas(SPLIT_LOT_NO)).toBe(true);
    });
    expect(scannedHas(ORIGINAL_LOT_NO)).toBe(true);
    expect(lotQueries(requests)).toEqual([ORIGINAL_LOT_NO, SPLIT_LOT_NO]);
  });
});

describe('MaterialInputScanScreen — 사번 없이 들어왔을 때', () => {
  const dialogText = messages.popChrome.workerNoDialog;
  const NO_WORKER: PopIdentity = { ...GATED, workerNo: null };

  const workersRoute = (): StubRoute => ({
    match: (request) => isGet(request, '/mdm/workers'),
    respond: (request) => {
      const workerNo = new URL(request.url).searchParams.get('workerNo');

      return jsonResponse(
        listBody(
          workerNo === '7001'
            ? [
                {
                  workerId: 7001,
                  workerNo: '7001',
                  workerName: '합성 작업자',
                  businessUnitId: 1,
                  plantId: 1,
                  statusCode: 'SAMPLE_ACTIVE',
                  isActive: true,
                },
              ]
            : [],
        ),
      );
    },
  });

  afterEach(() => {
    setWorkerSession(null);
  });

  it('들어오자마자 사번 입력 창을 열고, 취소하면 잠긴 채 「사번을 입력하세요」라고 말한다', async () => {
    const user = userEvent.setup();
    renderScreen([lotsRoute([lot()]), gateRoute(true), workersRoute()], NO_WORKER);

    const dialog = await screen.findByRole('dialog', { name: dialogText.title });
    /* 칸이 곧바로 키보드와 스캐너 입력을 받는다. */
    expect(document.activeElement).toBe(within(dialog).getByLabelText(dialogText.fieldLabel));

    await user.click(within(dialog).getByRole('button', { name: dialogText.cancel }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: dialogText.title })).toBeNull();
    });

    expect(screen.getByText(t.confirm.reasons.workerMissing)).toBeTruthy();
    expect(screen.getByRole('button', { name: t.confirm.goToProductionResult })).toHaveProperty(
      'disabled',
      true,
    );
    /* 스캔 칸은 받지 않고, 칠 수도 없다. */
    expect(screen.getByLabelText(t.scan.label)).toHaveProperty('readOnly', true);
    expect(screen.getByRole('button', { name: t.scanned.keypadSubmit })).toBeDisabled();

    /* 다시 여는 길: 「작업자」 빈 상태의 [사번 입력], 목록 줄, 스캔 칸. */
    await user.click(screen.getByRole('button', { name: dialogText.open }));
    expect(await screen.findByRole('dialog', { name: dialogText.title })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: dialogText.cancel }));

    const row = await within(scannedList()).findByText('SAMPLE-LOT-0001');
    await user.click(row);
    expect(await screen.findByRole('dialog', { name: dialogText.title })).toBeTruthy();
    expect(screen.getByRole('region', { name: t.qty.title })).toBeTruthy();
  });

  it('사번을 확인하면 창이 닫히고 같은 W/O에서 스캔을 받는다', async () => {
    const user = userEvent.setup();
    renderScreen([lotsRoute([lot()]), gateRoute(true), workersRoute()], NO_WORKER);

    const dialog = await screen.findByRole('dialog', { name: dialogText.title });
    await user.type(within(dialog).getByLabelText(dialogText.fieldLabel), '7001{Enter}');

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: dialogText.title })).toBeNull();
    });
    expect(screen.getByLabelText(t.scan.label)).toHaveProperty('readOnly', false);

    await scanCode(user, 'SAMPLE-LOT-0001');
    expect(await screen.findByText(t.scan.outcomes.material('예시 자재 A를'))).toBeTruthy();
    expect(screen.queryByText(t.confirm.reasons.workerMissing)).toBeNull();
  });

  it('없는 사번이면 창 안에서 사유를 말하고 잠근 채 둔다', async () => {
    const user = userEvent.setup();
    renderScreen([lotsRoute([lot()]), gateRoute(true), workersRoute()], NO_WORKER);

    const dialog = await screen.findByRole('dialog', { name: dialogText.title });
    await user.type(within(dialog).getByLabelText(dialogText.fieldLabel), '9999{Enter}');

    expect(await within(dialog).findByText(dialogText.unknown)).toBeTruthy();
    expect(screen.getByLabelText(t.scan.label)).toHaveProperty('readOnly', true);
  });
});

describe('MaterialInputScanScreen — 터치 타겟', () => {
  /*
   * 주 동작 [생산 작업으로]는 하단 동작 바에 선다(C-3). 크기는 작업 시작 하단 바와 같은 POP 터치
   * 규격이고 `pop.css` 바닥 띠 규칙이 맡는다 — jsdom은 스타일시트를 적용하지 않아 높이는 잴 수
   * 없다(측정 불가 경로). 여기서는 자리만 잰다.
   */
  it('주 동작은 하단 동작 바에 선다', () => {
    renderScreen([lotsRoute([lot()])]);

    const bar = screen.getByRole('region', { name: messages.screenPatterns.actionBar.region });
    expect(within(bar).getByRole('button', { name: t.confirm.goToProductionResult })).toBeTruthy();
  });

  /*
   * ⛔ 되돌릴 수 있는 조작까지 키우지 않는다 — 화면이 버튼으로 덮이면 정작 큰 것이 눈에
   * 띄지 않아 크기가 뜻을 잃는다.
   */
  it('되돌릴 수 있는 조작에는 걸지 않는다', async () => {
    const user = userEvent.setup();
    renderScreen([lotsRoute([lot()])]);

    await scanCode(user, 'SAMPLE-LOT-0001');
    await screen.findByText(t.scan.outcomes.material('예시 자재 A를'));

    expect(
      screen.getByRole('button', { name: t.scanned.removeMaterial('SAMPLE-LOT-0001') }).className,
    ).not.toContain('pop-touch-target');
  });
});

describe('MaterialInputScanScreen — 금형', () => {
  const header = (): HTMLElement => screen.getByRole('group', { name: t.band.title });

  /* 금형은 W/O 맥락이라 본문 맨 위 작업지시 띠에 둔다(C-21). 적정 타수를 넘으면 경고하되 막지 않는다. */
  it('지정한 금형을 머리줄에 보이고, 타수를 넘었으면 경고한다 — 다만 막지 않는다', async () => {
    const user = userEvent.setup();
    renderScreen(
      [
        lotsRoute([]),
        moldsRoute([mold({ currentShotCount: 50000, availableShotCount: 0 })]),
        gateRoute(true),
      ],
      GATED,
    );

    await scanCode(user, 'SAMPLE-MLD-01');

    expect(await within(header()).findByText('합성 금형 가 (SAMPLE-MLD-01)')).toBeTruthy();
    expect(await screen.findByText(t.scanned.shotCountExceeded('합성 금형 가'))).toBeTruthy();
    expect(screen.queryByText(DENIED_TEXT)).toBeNull();
    /* 자재 목록에는 금형 줄이 없다. */
    expect(within(scannedList()).queryByText(/금형/)).toBeNull();
  });

  /* 정상(적정 타수 안, 또는 적정 타수 미등록)은 따로 말하지 않는다(C-21 정상은 숨김). */
  it('타수를 넘지 않았으면 경고를 두지 않는다', async () => {
    const user = userEvent.setup();
    renderScreen([
      lotsRoute([]),
      moldsRoute([mold({ guaranteedShotCount: null, availableShotCount: null })]),
    ]);

    await scanCode(user, 'SAMPLE-MLD-01');

    expect(await screen.findByText(t.scan.outcomes.mold('합성 금형 가를'))).toBeTruthy();
    expect(screen.queryByText(t.scanned.shotCountExceeded('합성 금형 가'))).toBeNull();
    /* 타발 진행 막대는 두지 않는다. 막대는 자재 줄의 투입량 막대뿐이다. */
    expect(
      screen
        .queryAllByRole('progressbar')
        .every((bar) => bar.getAttribute('aria-label') === t.pairs.progressLabel),
    ).toBe(true);
  });
});

describe('MaterialInputScanScreen — 단말 게이팅', () => {
  /*
   * ⛔ **「판정할 수 없음」을 「통과」로 처리하지 않는다**(공유계약 F-6). 아래 넷은 작업자가
   * 할 일이 다르므로 문장이 갈려야 한다 — 합치면 열린 단말에서 관리자를 찾아가고, 막힌
   * 단말에서 되읽기를 반복한다.
   */
  it('단말을 모르면 막고 그 사실을 말한다', async () => {
    renderScreen([lotsRoute([lot()])]);

    expect(screen.getByRole('button', { name: t.confirm.goToProductionResult })).toHaveProperty(
      'disabled',
      true,
    );
    expect(screen.getByText(UNIDENTIFIED_TEXT)).toBeTruthy();
  });

  /* 사번이 없는 사유는 하단 바 「남은 일」 한 곳에서 말한다(C-4). 맨 위 띠를 겹쳐 세우지 않는다. */
  it('사번이 없으면 막고 「남은 일」로만 말한다', async () => {
    renderScreen([lotsRoute([lot()]), gateRoute(true)], { ...GATED, workerNo: null });

    expect(await screen.findByText(t.confirm.reasons.workerMissing)).toBeTruthy();
    expect(screen.getByRole('button', { name: t.confirm.goToProductionResult })).toHaveProperty(
      'disabled',
      true,
    );
    expect(screen.queryByText(messages.popChrome.workerMissing)).toBeNull();
  });

  it('권한이 닫혀 있으면 막고 관리자를 가리킨다', async () => {
    const user = userEvent.setup();
    renderScreen([lotsRoute([lot()]), gateRoute(false)], GATED);

    expect(await screen.findByText(DENIED_TEXT)).toBeTruthy();

    /* 담아도 사유가 바뀌지 않는다 — 담는 것으로 풀리는 문제가 아니다. */
    await scanCode(user, 'SAMPLE-LOT-0001');
    await screen.findByText(t.scan.outcomes.material('예시 자재 A를'));

    expect(screen.getByRole('button', { name: t.confirm.goToProductionResult })).toHaveProperty(
      'disabled',
      true,
    );
    expect(screen.getByText(DENIED_TEXT)).toBeTruthy();
  });

  /*
   * ⭐ 조회가 실패한 것과 권한이 없는 것은 **다른 사실**이다. 앞은 작업자가 다시 시도해 스스로
   * 풀 수 있고 뒤는 그럴 수 없다 — 그래서 이 갈래에만 다시 시도할 경로를 준다(G-3).
   */
  it('권한을 확인하지 못하면 「확인할 수 없다」고 말하고 다시 시도할 길을 준다', async () => {
    renderScreen(
      [
        lotsRoute([lot()]),
        {
          match: (request) => isGet(request, TERMINAL_PROCESSES_PATH),
          respond: () => new Response(null, { status: 500 }),
        },
      ],
      GATED,
    );

    expect(await screen.findByText(t.confirm.reasons.unavailable)).toBeTruthy();
    expect(screen.getByRole('button', { name: t.confirm.retry })).toBeTruthy();
    expect(screen.queryByText(DENIED_TEXT)).toBeNull();
  });

  /*
   * ⭐ **구성되지 않은 공정은 열려 있지 않다.** 계약이 「기본은 닫힘」이라 적었다 — 이 단말의
   * 구성에 그 공정 행이 아예 없으면 「없으니 통과」가 아니라 「닫혀 있다」로 읽어야 한다.
   * 반대로 두면 **설정되지 않은 단말이 전부 열린 단말이 된다.**
   */
  it('이 공정의 구성이 아예 없으면 닫힌 것으로 읽는다', async () => {
    renderScreen(
      [
        lotsRoute([lot()]),
        {
          match: (request) => isGet(request, TERMINAL_PROCESSES_PATH),
          /* 다른 공정만 구성돼 있다 — 우리가 묻는 공정의 행은 없다. */
          respond: () =>
            jsonResponse({ items: [{ processes: [{ processId: 7999 }], canInputMaterial: true }] }),
        },
      ],
      GATED,
    );

    expect(await screen.findByText(DENIED_TEXT)).toBeTruthy();
  });

  /*
   * ⭐ **플래그가 응답에 없으면 닫힌 것이다**(2026-08-31 설계 통지). 계약이 8플래그를
   * `required` 로 두지 않았고 전부 「기본은 닫힘」이다 — `flag !== false` 로 읽으면 값이 없을 때
   * 통과하고, **버튼이 항상 열린 채로 굳는다.** 화면은 정상으로 보이므로 눈으로는 드러나지
   * 않는다.
   */
  it('행은 있는데 플래그가 없으면 닫힌 것으로 읽는다', async () => {
    renderScreen(
      [
        lotsRoute([lot()]),
        {
          match: (request) => isGet(request, TERMINAL_PROCESSES_PATH),
          /* 이 공정의 행은 있는데 자재 투입 플래그만 빠져 있다. */
          respond: () => jsonResponse({ items: [{ processId: PROCESS_ID }] }),
        },
      ],
      GATED,
    );

    expect(await screen.findByText(DENIED_TEXT)).toBeTruthy();
    expect(screen.getByRole('button', { name: t.confirm.goToProductionResult })).toHaveProperty(
      'disabled',
      true,
    );
  });

  /* 권한이 없을 때 「다시 시도」를 두면 작업자가 풀 수 없는 것을 되풀이한다. */
  it('권한이 닫힌 것에는 다시 시도를 붙이지 않는다', async () => {
    renderScreen([lotsRoute([lot()]), gateRoute(false)], GATED);

    await screen.findByText(DENIED_TEXT);
    expect(screen.queryByRole('button', { name: t.confirm.retry })).toBeNull();
  });

  /*
   * ⭐ **조회가 도는 동안에도 막는다.** 여는 쪽으로 두면 답이 오기 전 찰나에 눌린 확정이
   * 게이팅을 지나친다 — 스캔을 마친 작업자는 그 버튼을 바로 누른다.
   */
  it('확인이 끝나기 전에는 열지 않는다', async () => {
    let releaseGate = (): void => undefined;
    const gateHeld = new Promise<void>((resolve) => {
      releaseGate = resolve;
    });

    const stub = createStubFetch([...receiptRoutes(), lotsRoute([lot()]), gateRoute(true)]);
    const fetch: StubFetch = async (request) => {
      if (isGet(request, TERMINAL_PROCESSES_PATH)) await gateHeld;

      return stub(request);
    };

    renderWithProviders(
      <PopIdentityProvider value={GATED}>
        <>
          <PuToastHost />
          <MaterialInputScanScreen />
        </>
      </PopIdentityProvider>,
      { fetch, route: ROUTE },
    );

    await waitFor(() => {
      expect(screen.getByText(t.confirm.reasons.checking)).toBeTruthy();
    });
    expect(screen.getByRole('button', { name: t.confirm.goToProductionResult })).toHaveProperty(
      'disabled',
      true,
    );

    releaseGate();
    /* 확인이 끝나면 「확인 중」은 사라진다 — 그 뒤로는 담긴 것이 없어 말없이 잠겨 있다. */
    await waitFor(() => {
      expect(screen.queryByText(t.confirm.reasons.checking)).toBeNull();
    });
    expect(screen.getByRole('button', { name: t.confirm.goToProductionResult })).toHaveProperty(
      'disabled',
      true,
    );
  });

  /*
   * 열려 있고 · 담았고 · 수량까지 있어야 비로소 눌린다 — 이 화면이 실제로 투입할 수 있는
   * 유일한 상태다. **수량이 빠진 채로 열리면** 갖춰지지 않은 값이 되돌릴 수 없는 기록에 실린다.
   */
  /*
   * ⭐ 다음 작업 [생산 작업으로]는 기록된 것이 있어야 열린다(사용자 화면 확인 결정 2026-10-23). 담기만 하거나
   * 수량만 친 상태로 닫으면 그 줄은 아무 데도 남지 않고 사라진다 — 기록은 「기록」이 한다.
   */
  it('스캔하기 전에는 다음 작업이 잠기고, 스캔하면 곧 보낼 투입이 생겨 열린다', async () => {
    const user = userEvent.setup();
    renderScreen([lotsRoute([lot()]), gateRoute(true)], GATED);

    expect(
      await screen.findByRole('button', { name: t.confirm.goToProductionResult }),
    ).toHaveProperty('disabled', true);

    await scanCode(user, 'SAMPLE-LOT-0001');
    await screen.findByText(t.scan.outcomes.material('예시 자재 A를'));

    /* 잔량으로 투입이 잡혔다(PI-26). 누르면 먼저 보내고 옮긴다. */
    await waitFor(() => {
      expect(screen.getByRole('button', { name: t.confirm.goToProductionResult })).toHaveProperty(
        'disabled',
        false,
      );
    });
  });

  /* 단말을 모르면 조회를 보내지 않는다 — 서버가 거절할 요청을 화면이 한 번 더 만들지 않는다. */
  it('단말을 모르면 게이팅을 조회하지 않는다', async () => {
    const { requests } = renderScreen([lotsRoute([lot()])]);

    await screen.findByText(UNIDENTIFIED_TEXT);
    expect(requests.some((request) => request.url.pathname.includes('/processes'))).toBe(false);
  });
});

describe('MaterialInputScanScreen — 자재 상태 표시', () => {
  /*
   * 스펙 §5-2 는 「정상만 투입 가능」이고 §6 예외표가 「Hold 자재 스캔 ⛔ 차단 — R37」이다.
   * 담아 두면 수량까지 넣은 뒤 확정에서 서버에 거부당한다 — 그 헛수고를 스캔 자리에서 끊는다
   * (omf-all-around#48). 최종 판정은 여전히 서버다.
   */
  it('⛔ 정상이 아닌 LOT 은 담지 않고 그 자리에서 사유를 말한다', async () => {
    const user = userEvent.setup();
    renderScreen([lotsRoute([lot({ statusCode: 'INSPECTION_PENDING', held: true })])]);

    await scanCode(user, 'SAMPLE-LOT-0001');

    /* 상태 «이름»은 코드값 조회로 받은 것을 쓴다 — 화면이 그 말을 지어내지 않는다. */
    await screen.findByText(t.scan.outcomes.blockedStatus('예시 자재 A는', '검사 대기'));
    expect(screen.queryByText(t.scan.outcomes.material('예시 자재 A를'))).toBeNull();
    /* 담기지 않았으므로 목록은 빈 안내로 남는다. */
    expect(scannedHas('SAMPLE-LOT-0001')).toBe(false);
  });

  it('정상 LOT 은 담고 상태와 보류 표식을 그대로 보인다', async () => {
    const user = userEvent.setup();
    renderScreen([lotsRoute([lot({ statusCode: 'NORMAL', held: true })])]);

    await scanCode(user, 'SAMPLE-LOT-0001');
    await screen.findByText(t.scan.outcomes.material('예시 자재 A를'));

    const item = within(scannedList()).getByText('SAMPLE-LOT-0001').closest('li');
    expect(item).not.toBeNull();
    expect(within(item as HTMLElement).getByText(t.scanned.heldMark)).toBeTruthy();
    /* 정상 상태는 보이지 않고(C-21), 보류만 예외 칩으로 편집 영역에도 선다. */
    expect(within(editor()).queryByText(/정상/)).toBeNull();
    expect(within(editor()).getByText(t.scanned.heldMark)).toBeTruthy();
  });
});

describe('MaterialInputScanScreen — 스캔 실패의 대체 경로', () => {
  /*
   * 스캐너가 죽으면 같은 칸에 코드를 바로 친다(공유계약 D-3). 라벨이 상해 못 읽으면 옆 [직접 입력]
   * 창에 번호를 넣는다(POP 통일 규칙 6). 받는 대상은 안내 문구에 적는다(C-13).
   */
  it('칸에 바로 친 코드를 Enter로 담고, 받는 대상을 안내 문구로 알린다', async () => {
    const user = userEvent.setup();
    renderScreen([lotsRoute([lot()])]);

    const field = screen.getByLabelText(t.scan.label);
    /* 칸 안 흐린 안내는 없다 — 받는 대상은 칸 위 이름이 말한다(#295 · 2026-11-19). */
    expect(field.getAttribute('placeholder')).toBeNull();
    expect(screen.getByRole('button', { name: messages.popUniform.scan.manual })).toBeTruthy();

    await user.type(field, 'SAMPLE-LOT-0001{Enter}');

    expect(await screen.findByText(t.scan.outcomes.material('예시 자재 A를'))).toBeTruthy();
  });
});

describe('MaterialInputScanScreen — 머리줄', () => {
  const workOrderRoute = (): StubRoute => ({
    match: (request) => isGet(request, `/production/work-orders/${String(WORK_ORDER_ID)}`),
    respond: () =>
      jsonResponse({
        workOrderId: WORK_ORDER_ID,
        workOrderNo: 'SAMPLE-WO-0001',
        workOrderTypeCode: 'NORMAL',
        processId: PROCESS_ID,
        processName: '합성 공정',
      }),
  });

  /* W/O·공정·긴급은 본문 맨 위 작업지시 띠에 선다(POP 통일 시안 #295). */
  const header = (): HTMLElement => screen.getByRole('group', { name: t.band.title });

  /* C-11 — 현재 W/O와 공정. 작업지시 번호는 사용자가 보는 번호다. */
  it('현재 W/O 번호와 공정을 보인다', async () => {
    renderScreen([lotsRoute([lot()]), gateRoute(true), workOrderRoute()], GATED);

    expect(await within(header()).findByText('SAMPLE-WO-0001')).toBeTruthy();
    expect(within(header()).getByText('합성 공정')).toBeTruthy();
  });

  /* C-13 — 내부 번호(세션 번호, 단말 번호, 작업지시 내부 번호)를 보이지 않는다. */
  it('내부 번호를 보이지 않는다', async () => {
    renderScreen([lotsRoute([lot()]), gateRoute(true), workOrderRoute()], GATED);

    await within(header()).findByText('합성 공정');
    expect(within(header()).queryByText(/#/)).toBeNull();
    expect(within(header()).queryByText(new RegExp(String(TERMINAL_ID)))).toBeNull();
    expect(within(header()).queryByText(new RegExp(String(WORK_ORDER_ID)))).toBeNull();
  });
});

describe('MaterialInputScanScreen — 끊겼을 때의 스캔', () => {
  /*
   * ⭐ **끊긴 것과 조회가 실패한 것은 작업자가 할 일이 다르다**(공유계약 G-3). 앞은 기다려야
   * 풀리고 뒤는 다시 읽으면 풀린다 — 합치면 끊긴 단말에서 되읽기를 반복한다.
   *
   * ⛔ **오프라인 조회를 대신 만들지 않는다.** 스캔은 LOT 상태를 함께 받는데 그것은 차단
   * 판정에 쓰이는 값이고, C-6 이 그 캐시를 금지한다 — 지난 상태를 보이면 보류된 자재가
   * 정상으로 읽힌다. 이 화면 §6 이 네트워크 두절에 요구한 것은 **쓰기 큐잉**이다.
   */
  it('끊긴 상태에서는 「다시 읽어라」고 하지 않는다', async () => {
    const user = userEvent.setup();

    const stub = createStubFetch([...receiptRoutes(), lotsRoute([lot()])]);
    const fetch: StubFetch = async (request) => {
      if (isGet(request, LOTS_PATH)) throw new TypeError('Failed to fetch');

      return stub(request);
    };

    renderWithProviders(
      <PopIdentityProvider value={GATED}>
        <>
          <PuToastHost />
          <MaterialInputScanScreen />
        </>
      </PopIdentityProvider>,
      { fetch, route: ROUTE },
    );

    /* 브라우저가 끊김을 알린 상태로 둔다 — 그때만 문구가 갈린다. */
    Object.defineProperty(globalThis.navigator, 'onLine', { value: false, configurable: true });
    globalThis.dispatchEvent(new Event('offline'));

    await scanCode(user, 'SAMPLE-LOT-0001');

    expect(await screen.findByText(t.scan.outcomes.offline)).toBeTruthy();
    expect(screen.queryByText(t.scan.outcomes.failed)).toBeNull();

    Object.defineProperty(globalThis.navigator, 'onLine', { value: true, configurable: true });
  });
});

/**
 * ⭐ **판정은 단말이 아니라 「단말 × 공정」에 붙는다.**
 *
 * 이 조회가 내는 것은 구성 전체가 아니라 「이 공정에서 투입할 수 있는가」라는 불리언 하나다 —
 * 단말만 캐시 키로 잡으면 같은 단말에서 공정이 바뀌었을 때 **앞 공정의 판정이 그대로 돌아오고,
 * 닫힌 공정이 열려 보인다.**
 */
describe('MaterialInputScanScreen — 게이팅 캐시', () => {
  const OTHER_PROCESS = 7903;

  /** 트리 «안에서» 공정을 바꾼다 — 캐시를 공유해야 「앞 판정이 돌아오는지」를 잴 수 있다. */
  const SwitchableProcess = () => {
    const [processId, setProcessId] = useState(PROCESS_ID);

    return (
      <PopIdentityProvider value={{ ...GATED, processes: [{ processId }] }}>
        <button
          type="button"
          onClick={() => {
            setProcessId(OTHER_PROCESS);
          }}
        >
          공정 바꾸기
        </button>
        <>
          <PuToastHost />
          <MaterialInputScanScreen />
        </>
      </PopIdentityProvider>
    );
  };

  it('같은 단말이라도 공정이 다르면 판정을 다시 받는다', async () => {
    const user = userEvent.setup();

    /* 이 단말은 7902 에서는 열려 있고 7903 에서는 닫혀 있다. */
    const twoProcesses: StubRoute = {
      match: (request) => isGet(request, TERMINAL_PROCESSES_PATH),
      respond: () =>
        jsonResponse({
          items: [
            { processId: PROCESS_ID, canInputMaterial: true },
            { processId: OTHER_PROCESS, canInputMaterial: false },
          ],
        }),
    };

    const stub = createStubFetch([...receiptRoutes(), lotsRoute([lot()]), twoProcesses]);
    renderWithProviders(<SwitchableProcess />, { fetch: stub, route: ROUTE });

    await screen.findByRole('button', { name: t.confirm.goToProductionResult });
    await user.click(screen.getByRole('button', { name: '공정 바꾸기' }));

    expect(await screen.findByText(DENIED_TEXT)).toBeTruthy();
  });
});

describe('MaterialInputScanScreen — 공정이 여럿인 단말', () => {
  const OTHER_PROCESS_ID = 7903;
  const MULTI: PopIdentity = {
    ...GATED,
    processes: [{ processId: OTHER_PROCESS_ID }, { processId: PROCESS_ID }],
  };
  const workOrderRoute: StubRoute = {
    match: (request) => isGet(request, `/production/work-orders/${String(WORK_ORDER_ID)}`),
    respond: () =>
      jsonResponse({
        workOrderId: WORK_ORDER_ID,
        workOrderNo: 'SAMPLE-WO',
        processId: PROCESS_ID,
        processName: '합성 사출',
      }),
  };
  const mappingRoute = (canInputMaterial: boolean): StubRoute => ({
    match: (request) => isGet(request, TERMINAL_PROCESSES_PATH),
    respond: () =>
      jsonResponse({
        items: [
          {
            processId: OTHER_PROCESS_ID,
            processName: '합성 조립',
            canInputMaterial: !canInputMaterial,
          },
          { processId: PROCESS_ID, processName: '합성 사출', canInputMaterial },
        ],
      }),
  });

  it('W/O 의 공정으로 판정해 「단말 미확인」 없이 연다', async () => {
    const user = userEvent.setup();
    renderScreen([lotsRoute([lot()]), workOrderRoute, mappingRoute(true)], MULTI);

    await scanCode(user, 'SAMPLE-LOT-0001');
    await screen.findByText(t.scan.outcomes.material('예시 자재 A를'));

    /* 판정의 네 갈래 문구가 하나도 서지 않으면 열린 것이다. */
    await waitFor(() => expect(screen.queryByText(t.confirm.reasons.checking)).toBeNull());
    for (const blocked of [
      UNIDENTIFIED_TEXT,
      t.confirm.reasons.unavailable,
      DENIED_TEXT,
      popGateDeniedText({ processName: '합성 사출' }, 'canInputMaterial'),
    ]) {
      expect(screen.queryByText(blocked)).toBeNull();
    }
  });

  it('작업지시를 일시적으로 읽지 못하면(500) 「확인할 수 없다」와 다시 시도를 주고, 다시 읽으면 풀린다', async () => {
    const user = userEvent.setup();
    let reads = 0;
    renderScreen(
      [
        lotsRoute([lot()]),
        {
          match: (request) => isGet(request, `/production/work-orders/${String(WORK_ORDER_ID)}`),
          respond: () => {
            reads += 1;
            return reads === 1
              ? jsonResponse({ message: 'Internal server error' }, { status: 500 })
              : jsonResponse({
                  workOrderId: WORK_ORDER_ID,
                  workOrderNo: 'SAMPLE-WO',
                  processId: PROCESS_ID,
                  processName: '합성 사출',
                });
          },
        },
        mappingRoute(false),
      ],
      MULTI,
    );

    expect(await screen.findByText(t.confirm.reasons.unavailable)).toBeTruthy();
    expect(screen.queryByText(/Internal server error/)).toBeNull();
    await user.click(screen.getByRole('button', { name: t.confirm.retry }));

    expect(
      await screen.findByText(popGateDeniedText({ processName: '합성 사출' }, 'canInputMaterial')),
    ).toBeTruthy();
    expect(reads).toBe(2);
  });

  it('작업지시를 읽지 못하면(401) 원인·조치와 매핑 확인 곳 아래에 서버 이유를 덧붙인다', async () => {
    const reason = '단말 인증 범위 밖입니다.';
    renderScreen(
      [
        lotsRoute([lot()]),
        {
          match: (request) => isGet(request, `/production/work-orders/${String(WORK_ORDER_ID)}`),
          respond: () =>
            jsonResponse(
              { errors: [{ scope: 'screen', code: 'PERMISSION_DENIED', message: reason }] },
              { status: 401 },
            ),
        },
        mappingRoute(true),
      ],
      MULTI,
    );

    expect(
      await screen.findByText(popGateUnidentifiedText(t.confirm.reasons.unidentified, reason)),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: t.confirm.goToProductionResult })).toHaveProperty(
      'disabled',
      true,
    );
  });

  it('W/O 공정의 자재 투입이 꺼져 있으면 공정 이름과 켜는 곳을 말하며 막는다', async () => {
    renderScreen([lotsRoute([lot()]), workOrderRoute, mappingRoute(false)], MULTI);

    expect(
      await screen.findByText(popGateDeniedText({ processName: '합성 사출' }, 'canInputMaterial')),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: t.confirm.goToProductionResult })).toHaveProperty(
      'disabled',
      true,
    );
  });
});

/* 피처 017 FR-028 · screens/P-02-03 노트 — 투입 스캔을 쓰지 않는 공정. */
describe('MaterialInputScanScreen — 투입 스캔 미사용 공정', () => {
  const workOrderRoute = (materialInputManaged: boolean): StubRoute => ({
    match: (request) => isGet(request, `/production/work-orders/${String(WORK_ORDER_ID)}`),
    respond: () =>
      jsonResponse({
        workOrderId: WORK_ORDER_ID,
        workOrderNo: 'SAMPLE-WO-0001',
        workOrderTypeCode: 'NORMAL',
        processId: PROCESS_ID,
        processName: '합성 포장',
        materialInputManaged,
      }),
  });

  it('US6-4 W/O 공정이 투입 스캔을 쓰지 않으면 안내를 보이고 스캔 칸·[투입 등록]을 막고 [생산 작업으로]를 연다', async () => {
    renderScreen([lotsRoute([lot()]), gateRoute(true), workOrderRoute(false)], GATED);

    expect(await screen.findByText(t.inputScanOff.title)).toBeTruthy();
    expect(screen.getByText(t.inputScanOff.body)).toBeTruthy();
    expect(screen.getByLabelText(t.scan.label)).toBeDisabled();
    expect(screen.getByRole('button', { name: t.scanned.keypadSubmit })).toBeDisabled();
    expect(screen.getByRole('button', { name: t.confirm.goToProductionResult })).toBeEnabled();
  });

  it('US6-4 O5 수령 자재가 없어도 「불출된 자재가 없습니다 / 자재 LOT을 스캔하면…」 빈 상태를 내지 않는다', async () => {
    renderScreen([lotsRoute([]), gateRoute(true), workOrderRoute(false)], GATED);

    expect(await screen.findByText(t.inputScanOff.title)).toBeTruthy();
    await waitFor(() => {
      expect(screen.queryByText(t.loading.receipt)).toBeNull();
    });
    expect(screen.queryByText(t.empty.receiptTitle)).toBeNull();
    expect(screen.queryByText(t.empty.receiptHint)).toBeNull();
  });

  it('US6-4 투입 스캔을 쓰는 공정은 안내 없이 지금처럼 스캔을 받는다', async () => {
    renderScreen([lotsRoute([lot()]), gateRoute(true), workOrderRoute(true)], GATED);

    await within(screen.getByRole('group', { name: t.band.title })).findByText('합성 포장');
    expect(screen.queryByText(t.inputScanOff.title)).toBeNull();
    expect(screen.getByLabelText(t.scan.label)).toBeEnabled();
  });

  it('US6-4 단말 공정 배정이 막혔으면 그 막힘을 먼저 보이고 스캔 미사용 안내는 내지 않는다', async () => {
    renderScreen([lotsRoute([lot()]), gateRoute(false), workOrderRoute(false)], GATED);

    expect(
      await screen.findByText(popGateDeniedText({ processName: '합성 포장' }, 'canInputMaterial')),
    ).toBeTruthy();
    expect(screen.queryByText(t.inputScanOff.title)).toBeNull();
  });
});

/* 피처 020 FR-021 · FR-022 · 시안 ④ — 출고된 LOT 만 · 미투입 목록. */
describe('MaterialInputScanScreen — 출고됐지만 아직 투입 안 한 LOT', () => {
  const ISSUED_PATH = `/production/work-orders/${String(WORK_ORDER_ID)}/issued-lots`;
  const scanWorkOrder: StubRoute = {
    match: (request) => isGet(request, `/production/work-orders/${String(WORK_ORDER_ID)}`),
    respond: () =>
      jsonResponse({
        workOrderId: WORK_ORDER_ID,
        workOrderNo: 'SAMPLE-WO-0001',
        workOrderTypeCode: 'NORMAL',
        processId: PROCESS_ID,
        processName: '합성 조립',
        materialInputManaged: true,
      }),
  };
  const issuedRow = (extra: Record<string, unknown>) => ({
    lotId: 1,
    lotNo: 'SYN-A-LOT1',
    itemId: 1,
    itemCode: 'SYN-A',
    itemName: '합성 자재 A',
    uomId: 1,
    uomCode: 'EA',
    issuedQty: 120,
    fieldReturnQty: 0,
    warehouseReturnQty: 0,
    returnedQty: 0,
    scrappedQty: 0,
    filledQty: 0,
    remainingQty: 120,
    inputState: 'SCANNED',
    inputRequired: true,
    lastIssuedAt: '2026-11-30T08:10:00+07:00',
    ...extra,
  });
  const issuedRoute = (items: unknown[]): StubRoute => ({
    match: (request) => isGet(request, ISSUED_PATH),
    respond: () => jsonResponse({ items }),
  });

  it('US6-4 스캔 공정 W/O — 스캔 안 한 LOT 만 남은 양과 함께, 관리자 투입 확인·채움 LOT 은 「관리자 확인」 칩으로 남긴다', async () => {
    renderScreen(
      [
        lotsRoute([lot()]),
        gateRoute(true),
        scanWorkOrder,
        issuedRoute([
          issuedRow({}),
          issuedRow({ lotId: 2, lotNo: 'SYN-A-LOT2', remainingQty: 80, inputState: 'NONE' }),
          issuedRow({
            lotId: 3,
            lotNo: 'SYN-B-LOT2',
            itemCode: 'SYN-B',
            itemName: '합성 자재 B',
            remainingQty: 30,
            inputState: 'CONFIRMED',
          }),
          issuedRow({ lotId: 4, lotNo: 'SYN-B-LOT3', remainingQty: 0, inputState: 'NONE' }),
        ]),
      ],
      GATED,
    );

    const block = await screen.findByRole('region', { name: t.issuedLots.title });
    expect(await within(block).findByText('SYN-A-LOT2')).toBeTruthy();
    expect(within(block).getByText('남은 80 EA')).toBeTruthy();
    expect(within(block).getByText('SYN-B-LOT2')).toBeTruthy();
    expect(within(block).getByText(t.issuedLots.adminConfirmed)).toBeTruthy();
    expect(within(block).queryByText('SYN-A-LOT1')).toBeNull();
    expect(within(block).queryByText('SYN-B-LOT3')).toBeNull();
    expect(within(block).getByText(t.issuedLots.note)).toBeTruthy();
  });

  it('US6-4 남은 LOT 이 없으면 「출고된 자재 LOT 을 모두 투입했습니다.」', async () => {
    renderScreen(
      [lotsRoute([lot()]), gateRoute(true), scanWorkOrder, issuedRoute([issuedRow({})])],
      GATED,
    );

    expect(await screen.findByText(t.issuedLots.emptyTitle)).toBeTruthy();
  });

  /* omf-all-around#480 — 이 작업지시로 출고되지 않은 자재 LOT 은 스캔할 때 막는다([투입 등록]까지 가지 않는다). */
  it('#480 출고 목록에 없는 자재 LOT 을 스캔하면 담지 않고 바로 알린다', async () => {
    const user = userEvent.setup();
    const { requests } = renderScreen(
      [
        lotsRoute([lot()]),
        gateRoute(true),
        scanWorkOrder,
        issuedRoute([issuedRow({ inputState: 'NONE' })]),
      ],
      GATED,
    );
    await screen.findByRole('region', { name: t.issuedLots.title });
    const before = requests.filter((request) => request.url.pathname === ISSUED_PATH).length;

    await scanCode(user, 'SAMPLE-LOT-0001');

    expect(await screen.findByText(t.scan.outcomes.notIssued)).toBeTruthy();
    expect(scannedHas('SAMPLE-LOT-0001')).toBe(false);
    /* 읽어 둔 목록에 없으면 한 번 다시 읽고 판단한다 — 화면을 연 뒤 출고됐을 수 있다. */
    expect(requests.filter((request) => request.url.pathname === ISSUED_PATH).length).toBe(
      before + 1,
    );
  });

  it('#480 출고 목록에 있는 자재 LOT 은 종전처럼 담는다', async () => {
    const user = userEvent.setup();
    renderScreen(
      [
        lotsRoute([lot()]),
        gateRoute(true),
        scanWorkOrder,
        issuedRoute([
          issuedRow({ lotId: lot().lotId, lotNo: 'SAMPLE-LOT-0001', inputState: 'NONE' }),
        ]),
      ],
      GATED,
    );
    await screen.findByRole('region', { name: t.issuedLots.title });

    await scanCode(user, 'SAMPLE-LOT-0001');

    expect(await screen.findByText(t.scan.outcomes.material('예시 자재 A를'))).toBeTruthy();
    expect(screen.queryByText(t.scan.outcomes.notIssued)).toBeNull();
  });

  it('#480 출고 목록이 비었으면(추적 시스템 연동 작업지시 등) 막지 않고 판정을 서버에 맡긴다', async () => {
    const user = userEvent.setup();
    const { requests } = renderScreen(
      [lotsRoute([lot()]), gateRoute(true), scanWorkOrder, issuedRoute([])],
      GATED,
    );
    /* 출고된 LOT 이 없으면 구획을 그리지 않는다 — 목록을 읽었는지는 요청으로 본다. */
    await waitFor(() => {
      expect(requests.some((request) => request.url.pathname === ISSUED_PATH)).toBe(true);
    });
    await screen.findByText('SAMPLE-LOT-0001');
    expect(screen.queryByRole('region', { name: t.issuedLots.title })).toBeNull();
    expect(screen.queryByText(t.issuedLots.emptyTitle)).toBeNull();

    await scanCode(user, 'SAMPLE-LOT-0001');

    expect(await screen.findByText(t.scan.outcomes.material('예시 자재 A를'))).toBeTruthy();
    expect(screen.queryByText(t.scan.outcomes.notIssued)).toBeNull();
  });

  it('US6-10 투입 스캔 미사용 공정은 미투입 목록을 묻지도 그리지도 않는다', async () => {
    const { requests } = renderScreen(
      [
        lotsRoute([lot()]),
        gateRoute(true),
        {
          ...scanWorkOrder,
          respond: () =>
            jsonResponse({
              workOrderId: WORK_ORDER_ID,
              workOrderNo: 'SAMPLE-WO-0001',
              workOrderTypeCode: 'NORMAL',
              processId: PROCESS_ID,
              processName: '합성 포장',
              materialInputManaged: false,
            }),
        },
        issuedRoute([issuedRow({ inputState: 'NONE' })]),
      ],
      GATED,
    );

    expect(await screen.findByText(t.inputScanOff.title)).toBeTruthy();
    expect(screen.queryByRole('region', { name: t.issuedLots.title })).toBeNull();
    expect(requests.some((request) => request.url.pathname === ISSUED_PATH)).toBe(false);
  });
});
