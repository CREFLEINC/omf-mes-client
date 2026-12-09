import { messages } from '@omf-mes/i18n';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { SessionProvider } from '../../patterns/session';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import {
  TODAY,
  closedPlant,
  codeValuesResponse,
  cycleCodeValues,
  gaugeDetail,
  gaugeItems,
  gaugeNotRequired,
  gaugeValid,
  historyTypeCodeValues,
  resultCodeValues,
  calibrationItems,
  calibrationsResponse,
  gaugesResponse,
  makeCalibration,
  lockedCode,
  makeCodeValue,
  makeGauge,
  pageOf,
  plantItems,
  plantsResponse,
  statusCodeValues,
  typeCodeValues,
  uomsResponse,
} from './fixtures';
import type { CodeValue } from './code-options';
import { GaugeMasterScreen } from './screen';
import type { Equipment } from './types';

const t = messages.gaugeMaster;

/** 요청한 그룹에 맞는 코드값을 준다 — 세 그룹이 한 경로를 쓴다. */
const codeValuesFor = (codeGroupCode: string | null): CodeValue[] => {
  if (codeGroupCode === 'CYCLE_TYPE') return cycleCodeValues;
  if (codeGroupCode === 'CALIBRATION_HISTORY_TYPE') return historyTypeCodeValues;
  if (codeGroupCode === 'CALIBRATION_RESULT') return resultCodeValues;

  /* ⛔ 계측기 계열은 `INSTRUMENT_TYPE` 이다 — `EQUIPMENT_TYPE` 은 설비 계열 몫이다. */
  return codeGroupCode === 'INSTRUMENT_TYPE' ? typeCodeValues : statusCodeValues;
};

const isPath = (request: Request, pathname: string): boolean =>
  new URL(request.url).pathname === pathname;

interface RenderOptions {
  respondGauges?: (request: Request) => Response;
  respondPlants?: () => Response;
  respondCodeValues?: () => Response;
  respondUoms?: () => Response;
  respondCalibrations?: () => Response;
  respondDetail?: (request: Request) => Response;
  respondWrite?: (request: Request) => Response;
  respondCalibrationWrite?: (request: Request) => Response;
}

/** 나간 쓰기 하나. 없으면 시험이 거기서 멈추는 편이 낫다 — 다음 단언이 헛통과하지 않는다. */
const onlyWrite = (writes: readonly Request[]): Request => {
  const [first] = writes;

  if (first === undefined) throw new Error('나간 쓰기가 없습니다.');

  return first;
};

/** 경로 끝의 식별자. 스텁이 늘 같은 건을 돌려주지 않게 한다. */
const idOf = (request: Request): number => Number(new URL(request.url).pathname.split('/').at(-1));

/** 요청이 실제로 무엇을 실어 갔는지 본다 — 조건을 서버로 몰았음을 그것으로 증명한다. */
const renderScreen = (options: RenderOptions = {}) => {
  const sent: URL[] = [];
  const codeValueSent: URL[] = [];
  /** 공장 조회가 실어 간 조건 — 문 닫은 공장까지 받아 오는지 본다 */
  const plantSent: URL[] = [];
  /** 검교정 이력 조회가 실어 간 조건 — 고른 계측기로 좁혔는지 본다 */
  const calibrationSent: URL[] = [];

  /** 쓰기 요청 원본 — 본문과 헤더를 그대로 본다 */
  const writes: Request[] = [];

  const defaultDetail = (request: Request): Response => {
    const found = gaugeItems.find((item) => item.equipmentId === idOf(request));

    return found === undefined
      ? jsonResponse({ message: '없는 계측기' }, { status: 404 })
      : jsonResponse(gaugeDetail(found), { headers: { ETag: '9' } });
  };

  const fetch = createStubFetch([
    {
      match: (request) => isPath(request, '/mdm/equipments') && request.method !== 'GET',
      respond: (request) => {
        writes.push(request.clone());
        return (options.respondWrite ?? (() => jsonResponse(gaugeNotRequired)))(request);
      },
    },
    {
      match: (request) => isPath(request, '/mdm/equipments'),
      respond: (request) => {
        sent.push(new URL(request.url));
        return (options.respondGauges ?? (() => jsonResponse(gaugesResponse())))(request);
      },
    },
    {
      match: (request) =>
        new URL(request.url).pathname.startsWith('/mdm/equipments/') && request.method !== 'GET',
      respond: (request) => {
        writes.push(request.clone());
        return (options.respondWrite ?? (() => jsonResponse(gaugeNotRequired)))(request);
      },
    },
    {
      match: (request) => new URL(request.url).pathname.startsWith('/mdm/equipments/'),
      respond: (request) => (options.respondDetail ?? defaultDetail)(request),
    },
    {
      match: (request) => isPath(request, '/maintenance/calibrations') && request.method === 'POST',
      respond: (request) => {
        writes.push(request.clone());
        return (
          options.respondCalibrationWrite ??
          (() => jsonResponse(makeCalibration(9999, TODAY), { status: 201 }))
        )(request);
      },
    },
    {
      match: (request) => isPath(request, '/maintenance/calibrations'),
      respond: (request) => {
        calibrationSent.push(new URL(request.url));
        return (options.respondCalibrations ?? (() => jsonResponse(calibrationsResponse())))();
      },
    },
    {
      match: (request) => isPath(request, '/mdm/uoms'),
      respond: () => (options.respondUoms ?? (() => jsonResponse(uomsResponse())))(),
    },
    {
      match: (request) => isPath(request, '/mdm/plants'),
      respond: (request) => {
        plantSent.push(new URL(request.url));
        return (options.respondPlants ?? (() => jsonResponse(plantsResponse())))();
      },
    },
    {
      match: (request) => isPath(request, '/mdm/code-values'),
      respond: (request) => {
        const url = new URL(request.url);
        codeValueSent.push(url);

        if (options.respondCodeValues !== undefined) return options.respondCodeValues();

        return jsonResponse(
          codeValuesResponse(codeValuesFor(url.searchParams.get('codeGroupCode'))),
        );
      },
    },
  ]);

  const user = userEvent.setup();
  const view = renderWithProviders(
    <SessionProvider>
      <GaugeMasterScreen today={TODAY} />
    </SessionProvider>,
    { session: null, fetch },
  );

  return { ...view, user, sent, codeValueSent, plantSent, calibrationSent, writes };
};

const listPane = () => screen.getByRole('region', { name: t.paneTitle });
/** 조회 조건 상자 — 목록과 따로 선다(#350 통일 배치 · #369). 계측기 등록 단추도 여기 있다. */
const filterPane = () => screen.getByRole('region', { name: messages.common.paneList.filter });

/** 조회 줄의 상태 칸에서 고른다 — 고르는 즉시 걸린다(사용 여부 · 폐기 포함을 합침 · 2026-12-09 안 B). */
const pickStatus = async (user: ReturnType<typeof userEvent.setup>, label: string) => {
  await user.click(within(filterPane()).getByRole('combobox', { name: t.filters.statusLabel }));
  await user.click(await screen.findByRole('option', { name: label }));
};

/** 조회 줄의 검교정 칸에서 「기한 지남」을 고른다 — 고르는 즉시 걸린다. */
const pickOverdue = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(
    within(filterPane()).getByRole('combobox', { name: t.filters.calibrationLabel }),
  );
  await user.click(await screen.findByRole('option', { name: t.filters.calibrationOverdue }));
};

/** 줄을 골라 상세 머리의 [수정]으로 수정 창을 연다(관리 열을 걷음 · 2026-12-09 안 B). */
const openEditOf = async (user: ReturnType<typeof userEvent.setup>, code: string) => {
  await user.click(within(await rowOf(code)).getByRole('cell', { name: code }));
  await user.click(await screen.findByRole('button', { name: t.actions.editRow(code) }));
  return screen.findByRole('dialog');
};

/* 목록 줄만 짚는다 — 상세 표에도 같은 번호 칸이 선다(#369). */
const rowOf = async (code: string) => {
  const cell = await within(await screen.findByRole('region', { name: t.paneTitle })).findByRole(
    'cell',
    { name: code },
  );
  return cell.closest('tr') as HTMLElement;
};

describe('W-05-11 계측기 마스터 — 목록', () => {
  it('계측기를 조회해 목록에 보인다', async () => {
    renderScreen();

    expect(await screen.findByRole('cell', { name: 'GA-01' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'GA-04' })).toBeInTheDocument();
    expect(within(listPane()).getByRole('heading', { name: t.paneTitle })).toBeInTheDocument();
    expect(within(listPane()).getByRole('table', { name: t.paneTitle })).toBeInTheDocument();
  });

  /*
   * ⭐ 이 화면의 본론 — 네 모양이 **서로 다른 말**로 선다.
   * 「아직 안 함」이 「대상 아님」과 같은 말이면 채워야 할 것이 정상으로 보인다.
   */
  it('검교정을 네 모양으로 갈라 그린다 — 대상 아님·이력 없음·유효·만료', async () => {
    renderScreen();

    expect(within(await rowOf('GA-01')).getByText(t.calibration.notRequired)).toBeInTheDocument();
    expect(within(await rowOf('GA-02')).getByText(t.calibration.never)).toBeInTheDocument();
    expect(within(await rowOf('GA-03')).getByText(t.calibration.valid(26))).toBeInTheDocument();
    expect(within(await rowOf('GA-04')).getByText(t.calibration.expired(37))).toBeInTheDocument();
  });

  it('「대상 아님」과 「이력 없음」은 다른 말이다', () => {
    expect(t.calibration.notRequired).not.toBe(t.calibration.never);
  });

  /* 운용상태 · 사용 여부를 한 칸으로 — 사용 · 사용 중지 · 폐기(2026-12-09 안 B). */
  it('상태를 사용 · 사용 중지 · 폐기 한 말로 보인다', async () => {
    renderScreen({
      respondGauges: () =>
        jsonResponse(
          gaugesResponse([
            makeGauge(3060, 'GA-60'),
            makeGauge(3061, 'GA-61', { isActive: false }),
            makeGauge(3062, 'GA-62', { statusCode: 'DISPOSED', isActive: false }),
          ]),
        ),
    });

    expect(within(await rowOf('GA-60')).getByText(t.state.active)).toBeInTheDocument();
    expect(within(await rowOf('GA-61')).getByText(t.state.inactive)).toBeInTheDocument();
    expect(within(await rowOf('GA-62')).getByText(t.state.disposed)).toBeInTheDocument();
  });

  it('목록에 운용상태 · 사용유무 두 열과 관리 열을 두지 않는다', async () => {
    renderScreen();

    await rowOf('GA-01');

    const headers = within(listPane())
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent?.replace('drag_indicator', ''));
    expect(headers).toEqual([
      t.fields.gaugeCode,
      t.fields.gaugeName,
      t.fields.gaugeType,
      t.fields.calibration,
      t.fields.status,
    ]);
  });

  it('코드 그룹을 이름으로 부른다 — 정수 식별자를 싣지 않는다', async () => {
    const { codeValueSent } = renderScreen();

    await screen.findByRole('cell', { name: 'GA-01' });

    expect(codeValueSent.map((url) => url.searchParams.get('codeGroupCode'))).toContain(
      'EQUIPMENT_STATUS',
    );
    expect(codeValueSent.every((url) => url.searchParams.get('codeGroupId') === null)).toBe(true);
  });

  /* 공장은 목록에 두지 않는다 — 사용자의 데이터 접근 범위가 보일 것을 정한다(#369 사용자 지시). */
  it('목록에 공장 칸을 두지 않는다', async () => {
    renderScreen();

    await rowOf('GA-01');

    expect(
      within(listPane()).queryByRole('columnheader', { name: /공장/ }),
    ).not.toBeInTheDocument();
  });

  /*
   * 이름을 풀려면 문 닫은 공장까지 받아 와야 한다 — 받지 않으면 이름 자리에 번호가 선다.
   * ⭐ 좁힘은 «고를 목록» 한 자리에만 걸고, 조회에는 걸지 않는다.
   */
  it('공장을 받아 올 때 문 닫은 것까지 함께 받는다', async () => {
    const { plantSent } = renderScreen();

    await screen.findByRole('cell', { name: 'GA-01' });

    expect(plantSent.at(-1)?.searchParams.get('includeInactive')).toBe('true');
  });

  /* 좁힘은 «고를 목록» 한 자리에만 건다 — 이름 풀이와 고를 목록이 다른 규율을 쓴다. */
  it('문 닫은 공장은 고를 목록에 내지 않는다', async () => {
    const { user } = renderScreen({
      respondPlants: () => jsonResponse(plantsResponse([...plantItems, closedPlant])),
    });

    await screen.findByRole('cell', { name: 'GA-01' });
    await user.click(within(filterPane()).getByRole('combobox', { name: t.fields.plant }));

    expect(await screen.findByRole('option', { name: '제1공장' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /제3공장/ })).not.toBeInTheDocument();
  });

  /**
   * ⭐ **첫 조회부터 계열 전체를 건다**(통지 `client#404`). 계약이 값 여럿을 받으므로,
   * 고르지 않았으면 **계측기 계열 그룹의 값 전부**가 조건이 된다 — 그래서 이 화면은 언제나
   * 계측기만 보인다.
   */
  it('유형을 고르지 않으면 계열 전체를 조건으로 싣는다', async () => {
    const { sent } = renderScreen();

    await screen.findByRole('cell', { name: 'GA-01' });

    await waitFor(() => {
      expect(sent.map((url) => url.searchParams.get('equipmentTypeCode'))).toContain(
        'CALIPER,MICROMETER,GAUGE',
      );
    });
  });

  /**
   * ⛔ **유형 목록을 못 받으면 목록 조회를 열지 않는다.** 그것이 조회 조건이라, 열면 조건
   * 없이 나가고 **계측기가 아닌 설비가 이 화면에 선다** — 사용자는 그것을 계측기로 읽는다.
   */
  it('유형 목록을 받기 전에는 목록을 조회하지 않는다', async () => {
    const { sent } = renderScreen({
      respondCodeValues: () => jsonResponse({ errors: [] }, { status: 500 }),
    });

    /* 실패가 확정될 만큼 기다린 뒤에 잰다 — 바로 재면 아직 안 나간 것과 구별되지 않는다. */
    expect(await screen.findByRole('button', { name: messages.common.retry })).toBeInTheDocument();
    expect(sent).toHaveLength(0);
  });

  /** ⭐ 「다시 시도」라 말하면 누를 자리가 있어야 한다(G-23) — 스켈레톤이 영영 돌면 안 된다. */
  it('유형 목록을 못 받으면 왜 못 여는지 말한다', async () => {
    renderScreen({ respondCodeValues: () => jsonResponse({ errors: [] }, { status: 500 }) });

    expect(await screen.findByRole('button', { name: messages.common.retry })).toBeInTheDocument();
  });

  /**
   * ⛔ **빈 배열을 조건으로 보내지 않는다.** 계약이 `minItems: 1` 이라 거절당하고, 사용자는
   * 시드가 안 들어왔다는 사실 대신 조회 실패만 본다 — 그 사태는 선택칸이 이미 말한다(G-2).
   */
  it('그룹 값을 아직 못 받았으면 조건을 싣지 않는다', async () => {
    const { sent } = renderScreen({
      respondCodeValues: () => jsonResponse(codeValuesResponse([])),
    });

    await screen.findByRole('cell', { name: 'GA-01' });

    expect(sent.every((url) => url.searchParams.get('equipmentTypeCode') === null)).toBe(true);
  });

  /**
   * ⛔ **값을 코드에 박지 않는다.** 서버가 준 그룹의 값을 그대로 실으므로, 고객이 유형을
   * 넷째로 늘려도 화면은 손대지 않는다.
   */
  it('그룹에 값이 늘면 늘어난 값도 함께 나간다', async () => {
    const { sent } = renderScreen({
      respondCodeValues: () =>
        jsonResponse(
          codeValuesResponse([...typeCodeValues, makeCodeValue('HEIGHT_GAUGE', '하이트게이지')]),
        ),
    });

    await screen.findByRole('cell', { name: 'GA-01' });

    await waitFor(() => {
      expect(
        sent.some((url) =>
          (url.searchParams.get('equipmentTypeCode') ?? '').includes('HEIGHT_GAUGE'),
        ),
      ).toBe(true);
    });
  });

  /**
   * ⭐ **값 목록을 서버에서 받는다**(설계 회신 `omf-mes#195` · 시드 `omf-mes#182`) —
   * 화면이 값을 지어내지 않으므로 값이 늘어도 화면은 손대지 않는다.
   */
  it('유형 목록을 코드값 그룹에서 받아 고를 수 있다', async () => {
    const { user } = renderScreen();

    await screen.findByRole('cell', { name: 'GA-01' });
    await user.click(within(filterPane()).getByRole('combobox', { name: /계측기 유형/ }));

    expect(screen.getByRole('option', { name: '캘리퍼스' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: '마이크로미터' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: '게이지' })).toBeInTheDocument();
  });

  it('고른 유형이 조회 조건으로 나간다', async () => {
    const { user, sent } = renderScreen();

    await screen.findByRole('cell', { name: 'GA-01' });
    await user.click(within(filterPane()).getByRole('combobox', { name: /계측기 유형/ }));
    await user.click(screen.getByRole('option', { name: '캘리퍼스' }));
    await user.click(within(filterPane()).getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect(sent.some((url) => url.searchParams.get('equipmentTypeCode') === 'CALIPER')).toBe(
        true,
      );
    });
  });

  /* ⛔ 검교정 여부로 거르면 검교정을 안 하는 계측기가 사라진다 — 다른 축이다. */
  it('검교정 여부를 조회 조건으로 싣지 않는다', async () => {
    const { sent } = renderScreen();

    await screen.findByRole('cell', { name: 'GA-01' });

    expect(sent.every((url) => url.searchParams.get('calibrationRequired') === null)).toBe(true);
  });

  it('기본은 사용 중인 자산만 조회한다', async () => {
    const { sent } = renderScreen();

    await screen.findByRole('cell', { name: 'GA-01' });

    expect(sent.at(-1)?.searchParams.get('statusCode')).toBe('IN_SERVICE');
  });

  it('상태에서 폐기를 고르면 폐기된 것만 조회한다', async () => {
    const { user, sent } = renderScreen();

    await screen.findByRole('cell', { name: 'GA-01' });
    await pickStatus(user, t.state.disposed);

    await waitFor(() => {
      expect(sent.at(-1)?.searchParams.get('statusCode')).toBe('DISPOSED');
    });
    expect(sent.at(-1)?.searchParams.get('includeInactive')).toBe('true');
  });

  it('상태에서 전체를 고르면 상태 조건을 빼고 사용 중지까지 조회한다', async () => {
    const { user, sent } = renderScreen();

    await screen.findByRole('cell', { name: 'GA-01' });
    await pickStatus(user, t.filters.statusAll);

    await waitFor(() => {
      expect(sent.at(-1)?.searchParams.get('statusCode')).toBeNull();
    });
    expect(sent.at(-1)?.searchParams.get('includeInactive')).toBe('true');
  });

  /*
   * ⛔ **모아서 내는 조건이 즉시 적용된 조건을 되돌리면 안 된다.**
   * 검색칸은 「조회」를 눌러야 나가고 상태 칸은 바꾸는 즉시 나간다 — 두 축이 한 벌을 공유하면
   * 나중에 누른 쪽이 앞서 고른 것을 조용히 되돌린다.
   */
  it('상태를 고른 뒤 검색어로 조회해도 상태가 유지된다', async () => {
    const { user, sent } = renderScreen();

    await screen.findByRole('cell', { name: 'GA-01' });
    await pickStatus(user, t.filters.statusAll);

    await waitFor(() => {
      expect(sent.at(-1)?.searchParams.get('statusCode')).toBeNull();
    });

    await user.type(within(filterPane()).getByLabelText(t.filters.searchLabel), '캘리퍼');
    await user.click(within(filterPane()).getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect(sent.at(-1)?.searchParams.get('q')).toBe('캘리퍼');
    });
    expect(sent.at(-1)?.searchParams.get('statusCode')).toBeNull();
    expect(
      within(filterPane()).getByRole('combobox', { name: t.filters.statusLabel }),
    ).toHaveTextContent(t.filters.statusAll);
  });

  /*
   * 밖에서 조건이 되돌려지면(초기화) **입력칸도 따라가야 한다.**
   * 칸에 옛 낱말이 남아 있으면 목록과 칸이 어긋나고, 다음에 「조회」를 누르는 순간
   * 지운 줄 알았던 조건이 되살아난다.
   */
  it('적용한 검색어도 초기화가 거두고 검색칸을 비운다', async () => {
    const { user, sent } = renderScreen();

    await screen.findByRole('cell', { name: 'GA-01' });

    const box = within(filterPane()).getByLabelText(t.filters.searchLabel);
    await user.type(box, '캘리퍼{Enter}');
    await waitFor(() => {
      expect(sent.at(-1)?.searchParams.get('q')).toBe('캘리퍼');
    });

    await user.click(within(filterPane()).getByRole('button', { name: messages.common.reset }));

    await waitFor(() => {
      expect(box).toHaveValue('');
    });
  });

  it('초기화는 처음 값과 달라진 것이 있을 때만 보인다', async () => {
    const { user } = renderScreen();

    await screen.findByRole('cell', { name: 'GA-01' });
    expect(within(filterPane()).queryByRole('button', { name: messages.common.reset })).toBeNull();

    await user.type(within(filterPane()).getByLabelText(t.filters.searchLabel), '게');

    expect(within(filterPane()).getByRole('button', { name: messages.common.reset })).toBeVisible();
  });

  /*
   * ⛔ **아직 적용하지 않은 입력도 초기화가 거둬야 한다.**
   * 적용된 값을 보고 칸을 맞추는 것만으로는 부족하다 — 적용된 값이 이미 비어 있으면
   * 「달라진 것이 없다」가 되어 칸에 남은 낱말을 아무도 지우지 않는다. 그 상태로 「조회」를
   * 누르면 초기화한 줄 알았던 조건이 되살아난다. (브라우저 확인에서 잡힌 자리)
   */
  it('적용하지 않은 입력도 초기화가 거둔다', async () => {
    const { user } = renderScreen();

    await screen.findByRole('cell', { name: 'GA-01' });

    const box = within(filterPane()).getByLabelText(t.filters.searchLabel);
    await user.type(box, '게이지');
    expect(box).toHaveValue('게이지');

    await user.click(within(filterPane()).getByRole('button', { name: messages.common.reset }));

    await waitFor(() => {
      expect(box).toHaveValue('');
    });
  });

  it('검색어를 서버 조건으로 싣는다', async () => {
    const { user, sent } = renderScreen();

    await screen.findByRole('cell', { name: 'GA-01' });
    await user.type(within(filterPane()).getByLabelText(t.filters.searchLabel), '캘리퍼{Enter}');

    await waitFor(() => {
      expect(sent.at(-1)?.searchParams.get('q')).toBe('캘리퍼');
    });
  });

  /* ⚠ 밀림 조건은 계약에 없다 — 「만료」가 저장된 값이 아니라 화면 판정이라 그렇다. */
  it('밀림 조건은 이력 없음과 만료를 함께 남긴다', async () => {
    const { user } = renderScreen();

    await screen.findByRole('cell', { name: 'GA-01' });
    await pickOverdue(user);

    await waitFor(() => {
      expect(screen.queryByRole('cell', { name: 'GA-01' })).not.toBeInTheDocument();
    });
    expect(screen.getByRole('cell', { name: 'GA-02' })).toBeInTheDocument();
    expect(screen.queryByRole('cell', { name: 'GA-03' })).not.toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'GA-04' })).toBeInTheDocument();
  });

  it('밀림 조건을 서버로 보내지 않는다 — 화면이 판정한다', async () => {
    const { user, sent } = renderScreen();

    await screen.findByRole('cell', { name: 'GA-01' });
    await pickOverdue(user);

    await waitFor(() => {
      expect(screen.queryByRole('cell', { name: 'GA-01' })).not.toBeInTheDocument();
    });
    expect(sent.every((url) => url.searchParams.get('overdueOnly') === null)).toBe(true);
  });

  /*
   * ⭐ 목록이 잘린 채로 화면에서 거르면 잘려 나간 쪽의 밀린 계측기가 없는 것처럼 보인다.
   * 감추지 않고 밝힌다.
   */
  it('목록이 잘린 채 밀림 조건을 걸면 그 조건이 불러온 것만 덮는다고 알린다', async () => {
    const truncated = (items: Equipment[]) => ({ items, page: pageOf(items, 99) });
    const { user } = renderScreen({ respondGauges: () => jsonResponse(truncated(gaugeItems)) });

    await screen.findByRole('cell', { name: 'GA-01' });
    expect(screen.queryByText(t.overdueOnLoadedOnly)).not.toBeInTheDocument();

    await pickOverdue(user);

    expect(await screen.findByText(t.overdueOnLoadedOnly)).toBeInTheDocument();
  });

  it('목록이 잘리지 않았으면 밀림 안내를 세우지 않는다', async () => {
    const { user } = renderScreen();

    await screen.findByRole('cell', { name: 'GA-01' });
    await pickOverdue(user);

    await waitFor(() => {
      expect(screen.queryByRole('cell', { name: 'GA-01' })).not.toBeInTheDocument();
    });
    expect(screen.queryByText(t.overdueOnLoadedOnly)).not.toBeInTheDocument();
  });

  it('목록이 잘리면 전체 건수와 표시 건수를 알린다', async () => {
    renderScreen({
      respondGauges: () => jsonResponse({ items: gaugeItems, page: pageOf(gaugeItems, 99) }),
    });

    expect(await screen.findByText(t.listTruncated(4, 99))).toBeInTheDocument();
  });

  it('조회가 실패하면 다시 시도할 자리와 함께 알린다', async () => {
    renderScreen({ respondGauges: () => jsonResponse({ message: '서버 오류' }, { status: 500 }) });

    expect(await screen.findByText(messages.httpError.loadTitle)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: messages.common.retry })).toBeInTheDocument();
  });

  it('조건에 맞는 것이 없으면 조건을 되돌릴 자리를 준다', async () => {
    const { user } = renderScreen({ respondGauges: () => jsonResponse(gaugesResponse([])) });

    await screen.findByText(t.empty.noneTitle);
    await pickStatus(user, t.filters.statusAll);

    expect(await screen.findByText(t.empty.noMatchTitle)).toBeInTheDocument();
  });

  it('조건이 없는데 비었으면 조건 탓으로 돌리지 않는다', async () => {
    renderScreen({ respondGauges: () => jsonResponse(gaugesResponse([])) });

    expect(await screen.findByText(t.empty.noneTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.empty.noMatchTitle)).not.toBeInTheDocument();
  });

  /* 상태 · 검교정은 조회 줄의 선택 칸이다 — 체크칸 둘을 걷었다(2026-12-09 안 B). */
  it('상태는 처음엔 「사용」, 검교정은 「전체」이고 체크칸은 없다', async () => {
    renderScreen();

    await screen.findByRole('cell', { name: 'GA-01' });

    expect(
      within(filterPane()).getByRole('combobox', { name: t.filters.statusLabel }),
    ).toHaveTextContent(t.state.active);
    expect(
      within(filterPane()).getByRole('combobox', { name: t.filters.calibrationLabel }),
    ).toHaveTextContent(t.filters.calibrationAll);
    expect(within(filterPane()).queryByRole('checkbox')).toBeNull();
  });

  it('상태는 처음에 사용 중인 것만 조회한다', async () => {
    const { sent } = renderScreen();

    await screen.findByRole('cell', { name: 'GA-01' });

    /* 위 줄 라벨 건수를 세는 조회(미사용 포함)가 따로 나가므로 목록 조회 쪽을 찾아 본다. */
    expect(sent.some((url) => url.searchParams.get('includeInactive') === 'false')).toBe(true);
  });

  /* 서버에는 「사용 중지만」 조건이 없다 — 사용 중지 포함으로 받아 화면이 거른다. */
  it('상태에서 사용 중지를 고르면 사용 중지된 계측기만 보인다', async () => {
    const off = makeGauge(3050, 'GA-50', { isActive: false });
    const { user, sent } = renderScreen({
      respondGauges: () => jsonResponse(gaugesResponse([...gaugeItems, off])),
    });

    await screen.findByRole('cell', { name: 'GA-01' });
    await pickStatus(user, t.state.inactive);

    await waitFor(() => {
      expect(screen.queryByRole('cell', { name: 'GA-01' })).not.toBeInTheDocument();
    });
    expect(screen.getByRole('cell', { name: 'GA-50' })).toBeInTheDocument();
    expect(sent.at(-1)?.searchParams.get('includeInactive')).toBe('true');
  });

  /* 사용 중지는 화면이 거른다 — 목록 제목 건수도 보이는 줄 수를 따른다(서버 전체 수를 적으면 어긋난다). */
  it('사용 중지를 고르면 목록 제목 건수가 보이는 줄 수다', async () => {
    const off = makeGauge(3050, 'GA-50', { isActive: false });
    const { user } = renderScreen({
      respondGauges: () => jsonResponse(gaugesResponse([...gaugeItems, off])),
    });

    await screen.findByRole('cell', { name: 'GA-01' });
    await pickStatus(user, t.state.inactive);

    await screen.findByRole('cell', { name: 'GA-50' });
    expect(
      within(screen.getByRole('region', { name: t.paneTitle })).getByText(
        messages.common.paneList.count(1),
      ),
    ).toBeInTheDocument();
  });

  it('목록이 잘린 채 사용 중지를 고르면 그 조건이 불러온 것만 덮는다고 알린다', async () => {
    const { user } = renderScreen({
      respondGauges: () => jsonResponse({ items: gaugeItems, page: pageOf(gaugeItems, 99) }),
    });

    await screen.findByRole('cell', { name: 'GA-01' });
    await pickStatus(user, t.state.inactive);

    expect(await screen.findByText(t.inactiveOnLoadedOnly)).toBeInTheDocument();
  });

  it('선택 목록 조회가 실패해도 목록은 선다', async () => {
    renderScreen({ respondPlants: () => jsonResponse({ message: '서버 오류' }, { status: 500 }) });

    await rowOf('GA-01');

    expect(screen.getByText(t.optionsLoadFailed)).toBeInTheDocument();
  });
});

/*
 * 목록 | 상세 통일 배치(#350 · omf-all-around#369) — 줄 아무 곳이나 눌러 고르면 오른쪽에 상세가 서고,
 * 수정 · 사용 중지 · 폐기는 상세 머리 단추가 한다(2026-12-09 안 B).
 */
describe('W-05-11 계측기 마스터 — 고르기·상세', () => {
  const detailPane = () => screen.getByRole('region', { name: t.detail.title });

  it('처음에는 상세 자리에 고르라는 안내만 선다', async () => {
    renderScreen();

    await screen.findByRole('cell', { name: 'GA-03' });

    expect(within(detailPane()).getByText(t.detail.selectTitle)).toBeInTheDocument();
  });

  it('줄을 누르면 그 계측기의 상세가 서고, 다시 누르면 고르기를 푼다', async () => {
    const { user } = renderScreen();

    await user.click(within(await rowOf('GA-03')).getByText(gaugeValid.equipmentName));

    expect(
      await within(detailPane()).findByRole('heading', { name: gaugeValid.equipmentName }),
    ).toBeInTheDocument();
    expect(within(detailPane()).getByText('GA-03')).toBeInTheDocument();
    expect(within(detailPane()).getByText(t.fields.calibrationDueDate)).toBeInTheDocument();
    expect(within(detailPane()).getAllByText('2026-04-05').length).toBeGreaterThan(0);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(within(await rowOf('GA-03')).getByText(gaugeValid.equipmentName));

    expect(within(detailPane()).getByText(t.detail.selectTitle)).toBeInTheDocument();
  });

  it('수정은 상세 머리의 [수정]이 연다', async () => {
    const { user } = renderScreen();

    expect(await openEditOf(user, 'GA-03')).toBeInTheDocument();
  });

  /* 폐기된 계측기는 서버가 수정을 막는다 — 창을 열지 않게 단추를 사유와 함께 잠근다. */
  it('폐기된 계측기의 수정 단추는 잠기고 사유가 붙는다', async () => {
    const gone = makeGauge(3041, 'GA-41', { statusCode: 'DISPOSED' });
    const { user } = renderScreen({
      respondGauges: () => jsonResponse(gaugesResponse([...gaugeItems, gone])),
      respondDetail: () => jsonResponse(gaugeDetail(gone), { headers: { ETag: '9' } }),
    });

    await user.click(within(await rowOf('GA-41')).getByRole('cell', { name: 'GA-41' }));
    const button = await screen.findByRole('button', { name: t.actions.editRow('GA-41') });

    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('title', t.actionReasons.disposedNoEdit);
  });

  it('등록 창은 필수 칸을 채우기 전까지 저장을 잠근다', async () => {
    const { user } = renderScreen();

    await user.click(screen.getByRole('button', { name: '계측기' }));

    expect(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: messages.common.save,
      }),
    ).toBeDisabled();
  });
});

describe('W-05-11 계측기 마스터 — 등록·수정', () => {
  const form = () => screen.getByRole('dialog');

  const openEdit = openEditOf;

  /** 검교정 칸 첫 선택 — 대상 · 대상 아님(스위치를 걷음 · 2026-12-09 안 B). */
  const setTarget = async (user: ReturnType<typeof userEvent.setup>, target: boolean) => {
    await user.click(within(form()).getByRole('combobox', { name: t.fields.calibration }));
    await user.click(
      await screen.findByRole('option', {
        name: target ? t.form.calibrationTarget : t.form.calibrationNotTarget,
      }),
    );
  };

  it('코드를 누르면 수정 창이 열린다', async () => {
    const { user } = renderScreen();

    await openEdit(user, 'GA-03');

    expect(within(form()).getByLabelText(/계측기번호/)).toHaveValue('GA-03');
  });

  it('등록 창은 빈 값으로 연다', async () => {
    const { user } = renderScreen();

    await screen.findByRole('cell', { name: 'GA-01' });
    await user.click(screen.getByRole('button', { name: '계측기' }));

    expect(within(form()).getByLabelText(/계측기번호/)).toHaveValue('');
  });

  /* ⭐ 이 화면의 본론 — 형제 화면은 이 두 칸을 읽기만 한다. */
  it('검교정 주기를 이 화면에서 고친다', async () => {
    const { user } = renderScreen();

    await openEdit(user, 'GA-03');

    expect(within(form()).getByLabelText(/검교정 주기 간격/)).toBeEnabled();
    expect(within(form()).getByRole('combobox', { name: /검교정 주기 단위/ })).toBeEnabled();
  });

  it('정밀도도 이 화면에서 고친다', async () => {
    const { user } = renderScreen();

    await openEdit(user, 'GA-03');

    expect(within(form()).getByLabelText('정밀도')).toBeEnabled();
  });

  /* 대상이 아니면 주기는 뜻이 없다 — 한 줄에서 감춘다(2026-12-09 안 B). */
  it('검교정 대상이 아니면 주기 칸을 감춘다', async () => {
    const { user } = renderScreen();

    await openEdit(user, 'GA-01');

    expect(within(form()).getByRole('combobox', { name: t.fields.calibration })).toHaveTextContent(
      t.form.calibrationNotTarget,
    );
    expect(within(form()).queryByLabelText(/검교정 주기 간격/)).toBeNull();
    expect(within(form()).queryByRole('combobox', { name: /검교정 주기 단위/ })).toBeNull();
  });

  /*
   * ⛔ 형제 화면은 「주기 없이 켜면 거절당한다」는 이유로 켜기를 잠근다.
   * 여기서는 켜는 즉시 주기 칸이 열리므로 잠그면 검교정을 시작할 수가 없다.
   */
  it('검교정 대상을 고르면 주기 칸이 열린다', async () => {
    const { user } = renderScreen();

    await openEdit(user, 'GA-01');
    await setTarget(user, true);

    expect(within(form()).getByLabelText(/검교정 주기 간격/)).toBeEnabled();
    expect(within(form()).getByText(t.form.cycleEverySuffix)).toBeInTheDocument();
  });

  it('검교정 대상인데 주기를 비우면 저장을 잠근다', async () => {
    const { user, writes } = renderScreen();

    await openEdit(user, 'GA-01');
    await setTarget(user, true);

    expect(within(form()).getByRole('button', { name: messages.common.save })).toBeDisabled();
    expect(writes).toHaveLength(0);
  });

  /* 필수 칸이 비면 「저장」이 잠긴다(#369) — 정밀도는 한쪽을 채우면 다른 쪽이 필수다. */
  it('정밀도 값만 넣으면 단위를 채울 때까지 저장을 잠근다', async () => {
    const { user, writes } = renderScreen();

    await openEdit(user, 'GA-01');
    const save = within(form()).getByRole('button', { name: messages.common.save });
    expect(save).toBeEnabled();

    await user.type(within(form()).getByLabelText('정밀도'), '0.01');

    expect(save).toBeDisabled();
    expect(writes).toHaveLength(0);
  });

  it('고친 것을 저장하면 잠금 토큰과 멱등 키를 실어 보낸다', async () => {
    const { user, writes } = renderScreen();

    await openEdit(user, 'GA-03');
    await user.clear(within(form()).getByLabelText(/계측기명/));
    await user.type(within(form()).getByLabelText(/계측기명/), '새 이름');
    await user.click(within(form()).getByRole('button', { name: messages.common.save }));

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });
    expect(onlyWrite(writes).method).toBe('PUT');
    expect(onlyWrite(writes).headers.get('If-Match')).toBe('9');
    expect(onlyWrite(writes).headers.get('Idempotency-Key')).not.toBeNull();
  });

  /* ⭐ 전체 교체다 — 빼면 설비 마스터가 정한 소속이 지워진다. */
  it('보이지 않는 소속을 그대로 되돌려 보낸다', async () => {
    const withGroup = makeGauge(3020, 'GA-20', {
      productionLineId: 501,
      processId: 601,
      calibrationRequired: true,
      calibrationCycleTypeCode: 'MONTH',
      calibrationCycleInterval: 12,
    });
    const { user, writes } = renderScreen({
      respondGauges: () => jsonResponse(gaugesResponse([withGroup])),
      respondDetail: () => jsonResponse(gaugeDetail(withGroup), { headers: { ETag: '9' } }),
    });

    await openEdit(user, 'GA-20');
    await user.clear(within(form()).getByLabelText(/계측기명/));
    await user.type(within(form()).getByLabelText(/계측기명/), '새 이름');
    await user.click(within(form()).getByRole('button', { name: messages.common.save }));

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });

    const body = (await onlyWrite(writes).json()) as Record<string, unknown>;
    expect(body.productionLineId).toBe(501);
    expect(body.processId).toBe(601);
  });

  it('검교정 대상을 끄면 주기를 비워 보낸다', async () => {
    const cycled = makeGauge(3021, 'GA-21', {
      calibrationRequired: true,
      calibrationCycleTypeCode: 'MONTH',
      calibrationCycleInterval: 12,
    });
    const { user, writes } = renderScreen({
      respondGauges: () => jsonResponse(gaugesResponse([cycled])),
      respondDetail: () => jsonResponse(gaugeDetail(cycled), { headers: { ETag: '9' } }),
    });

    await openEdit(user, 'GA-21');
    await setTarget(user, false);
    await user.click(within(form()).getByRole('button', { name: messages.common.save }));

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });

    const body = (await onlyWrite(writes).json()) as Record<string, unknown>;
    expect(body.calibrationRequired).toBe(false);
    expect(body.calibrationCycleTypeCode).toBeNull();
    expect(body.calibrationCycleInterval).toBeNull();
  });

  it('코드가 잠겼으면 칸을 잠그고 사유를 밝히며 본문에서도 뺀다', async () => {
    const { user, writes } = renderScreen({
      respondDetail: () =>
        jsonResponse(gaugeDetail(gaugeNotRequired, { editability: lockedCode }), {
          headers: { ETag: '9' },
        }),
    });

    await openEdit(user, 'GA-01');

    await waitFor(() => {
      expect(within(form()).getByLabelText(/계측기번호/)).toBeDisabled();
    });

    await user.clear(within(form()).getByLabelText(/계측기명/));
    await user.type(within(form()).getByLabelText(/계측기명/), '새 이름');
    await user.click(within(form()).getByRole('button', { name: messages.common.save }));

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });
    expect(await onlyWrite(writes).json()).not.toHaveProperty('equipmentCode');
  });

  /* 공장을 옮기는 것은 자산을 옮기는 일이다 — 계약도 수정 본문에 받지 않는다. */
  /* 수정 창에는 공장 칸을 두지 않는다 — 소속은 등록 때 정해지고 여기서 바뀌지 않는다(#369). */
  it('수정 창에는 공장 칸이 없다', async () => {
    const { user } = renderScreen();

    await openEdit(user, 'GA-01');

    expect(within(form()).queryByRole('combobox', { name: /공장/ })).not.toBeInTheDocument();
    expect(within(form()).queryByText(t.fields.plant)).not.toBeInTheDocument();
  });

  it('등록에서는 공장을 고른다', async () => {
    const { user } = renderScreen();

    await screen.findByRole('cell', { name: 'GA-01' });
    await user.click(screen.getByRole('button', { name: '계측기' }));

    expect(within(form()).getByRole('combobox', { name: /공장/ })).toBeInTheDocument();
  });

  /* 상태 · 검교정 날짜는 상세에 있다 — 창에 다시 두지 않는다(2026-12-09 안 B). 날짜는 [+ 검교정] 기록이 바꾼다. */
  it('수정 창에는 상태 · 검교정 날짜를 두지 않는다', async () => {
    const { user } = renderScreen();

    await openEdit(user, 'GA-03');

    expect(within(form()).queryByText(t.fields.lastCalibrationDate)).toBeNull();
    expect(within(form()).queryByText(t.fields.calibrationDueDate)).toBeNull();
    expect(within(form()).queryByText(t.fields.status)).toBeNull();
  });

  it('검교정 이력이 없으면 상세 날짜 칸은 빈칸이 아니라 「-」다', async () => {
    const { user } = renderScreen();

    await user.click(within(await rowOf('GA-02')).getByRole('cell', { name: 'GA-02' }));

    const detail = screen.getByRole('region', { name: t.detail.title });
    await within(detail).findByText(t.fields.lastCalibrationDate);
    expect(within(detail).getAllByText(t.fields.notRecorded).length).toBeGreaterThan(0);
  });

  /* 고른 단위가 허용하는 자릿수를 넘기면 서버가 잘라 적은 것과 다른 값이 저장된다. */
  it('단위가 허용하는 소수 자릿수를 넘으면 막는다', async () => {
    const { user, writes } = renderScreen();

    await openEdit(user, 'GA-01');
    await user.type(within(form()).getByLabelText('정밀도'), '0.001');
    await user.click(within(form()).getByRole('combobox', { name: /정밀도 단위/ }));
    await user.click(await screen.findByRole('option', { name: '밀리미터' }));
    await user.click(within(form()).getByRole('button', { name: messages.common.save }));

    expect(
      await within(form()).findByText(messages.gaugeMaster.validation.precisionScale(2)),
    ).toBeInTheDocument();
    expect(writes).toHaveLength(0);
  });

  it('주기 단위 선택지를 공통코드에서 채운다', async () => {
    const { user } = renderScreen();

    await openEdit(user, 'GA-03');
    await user.click(within(form()).getByRole('combobox', { name: /검교정 주기 단위/ }));

    expect(await screen.findByRole('option', { name: '개월' })).toBeInTheDocument();
  });

  /*
   * ⛔ 코드값 시드가 아직 없거나(설계 omf-mes#182) 쓰지 않기로 한 값이 자료에 남아 있으면
   * 선택칸이 **자리표시만 보여 값이 없는 것처럼 보인다.** 사용자는 지워진 줄 알고 다시 고르고,
   * 원래 값은 그렇게 조용히 바뀐다. (브라우저 확인에서 잡힌 자리)
   */
  it('걸려 있는 주기 단위가 코드 목록에 없어도 칸이 그 값을 보인다', async () => {
    const { user } = renderScreen({
      respondCodeValues: () =>
        jsonResponse(codeValuesResponse([makeCodeValue('OTHER', '다른 값')])),
    });

    await openEdit(user, 'GA-03');
    await user.click(within(form()).getByRole('combobox', { name: /검교정 주기 단위/ }));

    expect(await screen.findByRole('option', { name: 'MONTH' })).toBeInTheDocument();
  });

  /* 숫자 FK는 값을 보존하되, 내부 번호 자체를 사용자가 읽는 이름으로 노출하지 않는다. */
  it('걸려 있는 정밀도 단위가 목록에 없으면 알 수 없음으로 보존한다', async () => {
    const gauge = makeGauge(3030, 'GA-30', { precisionValue: 0.5, precisionUomId: 9999 });
    const { user } = renderScreen({
      respondGauges: () => jsonResponse(gaugesResponse([gauge])),
      respondDetail: () => jsonResponse(gaugeDetail(gauge), { headers: { ETag: '9' } }),
    });

    await openEdit(user, 'GA-30');
    await user.click(within(form()).getByRole('combobox', { name: /정밀도 단위/ }));

    expect(
      await screen.findByRole('option', { name: messages.common.reference.unknown }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: '9999' })).not.toBeInTheDocument();
  });

  it('주기 단위 코드 그룹을 이름으로 부른다', async () => {
    const { user, codeValueSent } = renderScreen();

    await openEdit(user, 'GA-03');

    await waitFor(() => {
      expect(codeValueSent.map((url) => url.searchParams.get('codeGroupCode'))).toContain(
        'CYCLE_TYPE',
      );
    });
  });

  /* 빈 칸은 「저장」 잠금이 막는다(#369) — 형식 오류(주기 간격 0)로 칸 오류를 띄워 거두는지 잰다. */
  it('고치는 순간 그 칸의 오류를 거둔다', async () => {
    const { user } = renderScreen();

    await openEdit(user, 'GA-03');
    const interval = within(form()).getByLabelText(/검교정 주기 간격/);
    await user.clear(interval);
    await user.type(interval, '0');
    await user.click(within(form()).getByRole('button', { name: messages.common.save }));

    expect(
      await within(form()).findByText(messages.gaugeMaster.validation.intervalPositiveInteger),
    ).toBeInTheDocument();

    await user.type(interval, '6');

    await waitFor(() => {
      expect(
        within(form()).queryByText(messages.gaugeMaster.validation.intervalPositiveInteger),
      ).not.toBeInTheDocument();
    });
  });

  it('필수 칸을 비우면 저장을 잠그고, 다시 채우면 연다', async () => {
    const { user } = renderScreen();

    await openEdit(user, 'GA-01');
    const save = within(form()).getByRole('button', { name: messages.common.save });
    await user.clear(within(form()).getByLabelText(/계측기명/));

    expect(save).toBeDisabled();

    await user.type(within(form()).getByLabelText(/계측기명/), '새 이름');

    expect(save).toBeEnabled();
  });

  /*
   * ⭐ 확인 창과 이유가 다르다 — 저쪽은 되돌릴 수 없는 조작을 지키고, 이쪽은 **사용자가 친 값**을
   * 지킨다. 스크림 한 번에 입력이 통째로 사라지는 것은 말없는 유실이다.
   */
  it('스크림을 눌러도 창이 닫히지 않는다 — 친 값을 지킨다', async () => {
    const { user } = renderScreen();

    await openEdit(user, 'GA-01');
    await user.type(within(form()).getByLabelText(/계측기명/), '더 적는 중');

    fireEvent.click(screen.getByRole('dialog'));

    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('저장이 실패하면 창을 닫지 않고 알린다', async () => {
    const { user } = renderScreen({
      respondWrite: () => jsonResponse({ message: '서버 오류' }, { status: 500 }),
    });

    await openEdit(user, 'GA-03');
    await user.clear(within(form()).getByLabelText(/계측기명/));
    await user.type(within(form()).getByLabelText(/계측기명/), '새 이름');
    await user.click(within(form()).getByRole('button', { name: messages.common.save }));

    expect(await screen.findByText(messages.httpError.description)).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('서버가 준 필드 오류를 그 칸 옆에 낸다', async () => {
    const { user } = renderScreen({
      respondWrite: () =>
        jsonResponse(
          {
            errors: [
              {
                scope: 'field',
                field: 'equipmentCode',
                code: 'DUPLICATE',
                message: '이미 있는 번호입니다.',
              },
            ],
          },
          { status: 400 },
        ),
    });

    await openEdit(user, 'GA-03');
    await user.clear(within(form()).getByLabelText(/계측기명/));
    await user.type(within(form()).getByLabelText(/계측기명/), '새 이름');
    await user.click(within(form()).getByRole('button', { name: messages.common.save }));

    expect(await within(form()).findByText('이미 있는 번호입니다.')).toBeInTheDocument();
  });

  /* 서버가 준 오류도 그 칸을 고치면 낡은 말이 된다 — 로컬 오류만 거두면 반쪽이다. */
  it('서버가 준 필드 오류도 그 칸을 고치면 거둔다', async () => {
    const { user } = renderScreen({
      respondWrite: () =>
        jsonResponse(
          {
            errors: [
              {
                scope: 'field',
                field: 'equipmentCode',
                code: 'DUPLICATE',
                message: '이미 있는 번호입니다.',
              },
            ],
          },
          { status: 400 },
        ),
    });

    await openEdit(user, 'GA-03');
    await user.click(within(form()).getByRole('button', { name: messages.common.save }));

    expect(await within(form()).findByText('이미 있는 번호입니다.')).toBeInTheDocument();

    await user.type(within(form()).getByLabelText(/계측기번호/), '9');

    await waitFor(() => {
      expect(within(form()).queryByText('이미 있는 번호입니다.')).not.toBeInTheDocument();
    });
  });

  /* 등록에는 낙관적 잠금이 없다 — 아직 아무도 고칠 수 없는 것에 「누가 먼저 고쳤나」는 없다. */
  it('등록은 POST 로 나가고 잠금 토큰을 싣지 않는다', async () => {
    const { user, writes } = renderScreen();

    await screen.findByRole('cell', { name: 'GA-01' });
    await user.click(screen.getByRole('button', { name: '계측기' }));

    await user.type(within(form()).getByLabelText(/계측기번호/), 'GA-77');
    await user.type(within(form()).getByLabelText(/계측기명/), '새 계측기');
    await user.click(within(form()).getByRole('combobox', { name: /공장/ }));
    await user.click(await screen.findByRole('option', { name: '제1공장' }));
    /* 유형은 필수다 — 값 목록이 확정돼 실제로 고른다(설계 회신 `omf-mes#195`). */
    await user.click(within(form()).getByRole('combobox', { name: /계측기 유형/ }));
    await user.click(await screen.findByRole('option', { name: '캘리퍼스' }));
    await user.click(within(form()).getByRole('button', { name: messages.common.save }));

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });

    const request = onlyWrite(writes);
    expect(request.method).toBe('POST');
    expect(request.headers.get('If-Match')).toBeNull();
    expect(request.headers.get('Idempotency-Key')).not.toBeNull();

    const body = (await request.json()) as Record<string, unknown>;
    expect(body.plantId).toBe(11);
    expect(body.equipmentCode).toBe('GA-77');
    expect(body.equipmentTypeCode).toBe('CALIPER');
  });

  /* 저장하고 나면 목록이 옛 값을 그리고 있으면 안 된다 — 무효화가 그것을 막는다. */
  it('저장이 끝나면 목록을 다시 읽는다', async () => {
    let saved = false;
    const { user } = renderScreen({
      respondGauges: () =>
        jsonResponse(
          gaugesResponse([
            saved ? makeGauge(3003, 'GA-03', { equipmentName: '고친 이름' }) : gaugeValid,
          ]),
        ),
      respondWrite: () => {
        saved = true;
        return jsonResponse(gaugeValid);
      },
    });

    await openEdit(user, 'GA-03');
    await user.clear(within(form()).getByLabelText(/계측기명/));
    await user.type(within(form()).getByLabelText(/계측기명/), '고친 이름');
    await user.click(within(form()).getByRole('button', { name: messages.common.save }));

    expect(await screen.findByRole('cell', { name: '고친 이름' })).toBeInTheDocument();
  });

  /*
   * ⛔ 인라인으로 그릴 자리가 없는 칸의 오류를 「인라인」으로 분류하면 **어디에도 서지 않는다.**
   * 검교정 대상은 스위치라 오류 자리가 없으므로 배너로 올라와야 한다.
   */
  it('오류 자리가 없는 칸의 서버 오류는 배너로 올린다', async () => {
    const { user } = renderScreen({
      respondWrite: () =>
        jsonResponse(
          {
            errors: [
              {
                scope: 'field',
                field: 'calibrationRequired',
                code: 'INVALID',
                message: '검교정 대상은 이 유형에서 바꿀 수 없습니다.',
              },
            ],
          },
          { status: 400 },
        ),
    });

    await openEdit(user, 'GA-03');
    await user.click(within(form()).getByRole('button', { name: messages.common.save }));

    expect(
      await within(form()).findByText('검교정 대상은 이 유형에서 바꿀 수 없습니다.'),
    ).toBeInTheDocument();
  });

  /* 잠금 토큰을 못 얻으면 **보내지 않는다** — 상세를 못 읽으면 [수정] 단추 자체가 서지 않는다. */
  it('상세를 못 읽으면 수정 창을 열 길이 없다', async () => {
    const { user, writes } = renderScreen({
      respondDetail: () => jsonResponse({ message: '서버 오류' }, { status: 500 }),
    });

    await user.click(within(await rowOf('GA-03')).getByRole('cell', { name: 'GA-03' }));

    expect(await screen.findByText(messages.httpError.description)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.actions.editRow('GA-03') })).toBeNull();
    expect(writes).toHaveLength(0);
  });

  it('저장이 끝나면 창을 닫는다', async () => {
    const { user } = renderScreen();

    await openEdit(user, 'GA-03');
    await user.clear(within(form()).getByLabelText(/계측기명/));
    await user.type(within(form()).getByLabelText(/계측기명/), '새 이름');
    await user.click(within(form()).getByRole('button', { name: messages.common.save }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });
});

describe('W-05-11 계측기 마스터 — 나가는 중인 쓰기', () => {
  /*
   * ⛔ **나가는 중인 요청을 `reset()` 으로 끊지 않는다.** 끊으면 그 요청의 되먹임(성공 뒤
   * 창 닫기·알림, 실패 뒤 오류 표시)이 통째로 사라져, 화면은 아무 일도 없었다고 믿고 서버는
   * 이미 처리한 상태가 된다(client#96).
   */
  it('저장이 나가는 중에 Escape 로 나가도 그 저장의 결과가 사라지지 않는다', async () => {
    const user = userEvent.setup();

    /* 저장을 붙잡아 둘 손잡이. 초기값을 두어 「비어 있을 수 있는 값」이 되지 않게 한다. */
    let releaseWrite: () => void = () => undefined;
    const writeHeld = new Promise<void>((resolve) => {
      releaseWrite = () => {
        resolve();
      };
    });

    const fetchStub = async (request: Request): Promise<Response> => {
      const url = new URL(request.url);

      if (request.method === 'PUT' && url.pathname.startsWith('/mdm/equipments/')) {
        await writeHeld;
        return jsonResponse(gaugeValid);
      }
      if (url.pathname === '/mdm/plants') return jsonResponse(plantsResponse());
      if (url.pathname === '/mdm/uoms') return jsonResponse(uomsResponse());
      if (url.pathname === '/mdm/code-values') {
        return jsonResponse(
          codeValuesResponse(codeValuesFor(url.searchParams.get('codeGroupCode'))),
        );
      }
      if (url.pathname === '/mdm/equipments') return jsonResponse(gaugesResponse());
      if (url.pathname === '/maintenance/calibrations') {
        return jsonResponse(calibrationsResponse());
      }
      if (url.pathname.startsWith('/mdm/equipments/')) {
        return jsonResponse(gaugeDetail(gaugeValid), { headers: { ETag: '9' } });
      }

      throw new Error(`스텁에 없는 요청입니다: ${request.method} ${request.url}`);
    };

    renderWithProviders(
      <SessionProvider>
        <GaugeMasterScreen today={TODAY} />
      </SessionProvider>,
      { session: null, fetch: fetchStub },
    );

    const dialog = await openEditOf(user, 'GA-03');
    await user.clear(within(dialog).getByLabelText(/계측기명/));
    await user.type(within(dialog).getByLabelText(/계측기명/), '새 이름');
    await user.click(within(dialog).getByRole('button', { name: messages.common.save }));

    /*
     * 저장이 아직 나가는 중이다 — 이 상태에서 나간다.
     * ⚠ 「취소」는 저장 중 잠기지만 **Escape 는 막을 수 없다** — 그래서 나갈 수 있는 길이
     * 남아 있고, 그 길로 나가도 나가는 요청이 무너지지 않아야 한다.
     */
    await waitFor(() => {
      expect(within(dialog).getByRole('button', { name: messages.common.save })).toBeDisabled();
    });
    await user.keyboard('{Escape}');

    releaseWrite();

    // 되먹임이 끊기지 않았다면 성공 알림이 도착한다.
    expect(await screen.findByText(messages.common.saved)).toBeInTheDocument();
  });
});

describe('W-05-11 계측기 마스터 — 사용 중지·폐기', () => {
  /* 두 처리는 상세 상자 오른쪽 위에 있다(#369 사용자 지시) — 줄을 골라 상세를 세운 뒤 누른다. */
  const detailPane = () => screen.getByRole('region', { name: t.detail.title });

  const selectRow = async (user: ReturnType<typeof userEvent.setup>, code: string) => {
    await user.click(within(await rowOf(code)).getByText(code));
  };

  const confirmDialog = async (title: string) =>
    (await screen.findByRole('dialog', { name: title })) as HTMLElement;

  it('사용 중지는 확인을 거쳐 나간다', async () => {
    const { user, writes } = renderScreen();

    await selectRow(user, 'GA-03');
    await user.click(
      await within(detailPane()).findByRole('button', { name: t.retire.deactivateConfirm }),
    );

    const confirm = await confirmDialog(t.retire.deactivateTitle);
    expect(within(confirm).getByText(t.retire.deactivateNotReversibleHere)).toBeInTheDocument();
    expect(writes).toHaveLength(0);

    await user.click(within(confirm).getByRole('button', { name: t.retire.deactivateConfirm }));

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });
    expect(new URL(onlyWrite(writes).url).pathname).toMatch(/:deactivate$/);
  });

  /* 대상 상자가 이름인지 번호인지 밝힌다(#369 사용자 지시). */
  it('확인 창은 대상의 계측기명과 계측기번호를 이름표와 함께 보인다', async () => {
    const { user } = renderScreen();

    await selectRow(user, 'GA-03');
    await user.click(
      await within(detailPane()).findByRole('button', { name: t.retire.disposeConfirm }),
    );

    const confirm = await confirmDialog(t.retire.disposeTitle);
    expect(
      within(confirm).getByText(t.retire.targetName(gaugeValid.equipmentName)),
    ).toBeInTheDocument();
    expect(within(confirm).getByText(t.retire.targetCode('GA-03'))).toBeInTheDocument();
  });

  it('폐기는 확인을 거쳐 나가고 되돌릴 수 없다고 말한다', async () => {
    const { user, writes } = renderScreen();

    await selectRow(user, 'GA-03');
    await user.click(
      await within(detailPane()).findByRole('button', { name: t.retire.disposeConfirm }),
    );

    const confirm = await confirmDialog(t.retire.disposeTitle);
    expect(within(confirm).getByText(t.retire.disposeNotReversible)).toBeInTheDocument();

    await user.click(within(confirm).getByRole('button', { name: t.retire.disposeConfirm }));

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });
    expect(new URL(onlyWrite(writes).url).pathname).toMatch(/:dispose$/);
  });

  /* 두 처리의 무게가 다르다 — 창이 한 벌을 굳히면 그 차이가 사라진다. */
  it('두 확인 창이 서로 다른 말을 한다', async () => {
    const { user } = renderScreen();

    await selectRow(user, 'GA-03');
    await user.click(
      await within(detailPane()).findByRole('button', { name: t.retire.deactivateConfirm }),
    );
    const off = await confirmDialog(t.retire.deactivateTitle);
    expect(within(off).queryByText(t.retire.disposeNotReversible)).not.toBeInTheDocument();

    await user.click(within(off).getByRole('button', { name: messages.common.cancel }));
    await user.click(within(detailPane()).getByRole('button', { name: t.retire.disposeConfirm }));

    const dispose = await confirmDialog(t.retire.disposeTitle);
    expect(
      within(dispose).queryByText(t.retire.deactivateNotReversibleHere),
    ).not.toBeInTheDocument();
  });

  it('잠금 토큰과 멱등 키를 실어 보낸다', async () => {
    const { user, writes } = renderScreen();

    await selectRow(user, 'GA-03');
    await user.click(
      await within(detailPane()).findByRole('button', { name: t.retire.disposeConfirm }),
    );
    const confirm = await confirmDialog(t.retire.disposeTitle);
    await user.click(within(confirm).getByRole('button', { name: t.retire.disposeConfirm }));

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });
    expect(onlyWrite(writes).headers.get('If-Match')).toBe('9');
    expect(onlyWrite(writes).headers.get('Idempotency-Key')).not.toBeNull();
  });

  /* ⭐ 감추지 않고 잠근다 — 잠긴 까닭 문장은 내지 않는다(사용자 지시 · #360). */
  it('이미 사용 중지된 계측기는 중지 버튼을 잠근다', async () => {
    const off = makeGauge(3040, 'GA-40', { isActive: false });
    const { user } = renderScreen({
      respondGauges: () => jsonResponse(gaugesResponse([off])),
      respondDetail: () => jsonResponse(gaugeDetail(off), { headers: { ETag: '9' } }),
    });

    await selectRow(user, 'GA-40');

    await waitFor(() => {
      expect(
        within(detailPane()).getByRole('button', { name: t.retire.deactivateConfirm }),
      ).toBeDisabled();
    });
    expect(within(detailPane()).queryByText(t.actionReasons.alreadyInactive)).toBeNull();
  });

  it('이미 폐기된 계측기는 폐기 버튼을 잠근다', async () => {
    const gone = makeGauge(3041, 'GA-41', { statusCode: 'DISPOSED' });
    const { user } = renderScreen({
      respondGauges: () => jsonResponse(gaugesResponse([gone])),
      respondDetail: () => jsonResponse(gaugeDetail(gone), { headers: { ETag: '9' } }),
    });

    await selectRow(user, 'GA-41');

    await waitFor(() => {
      expect(
        within(detailPane()).getByRole('button', { name: t.retire.disposeConfirm }),
      ).toBeDisabled();
    });
    expect(within(detailPane()).queryByText(t.actionReasons.alreadyDisposed)).toBeNull();
  });

  /* 시드가 아직 없으면 값 목록이 빈다(설계 omf-mes#182) — 판정 없이 버튼을 열지 않는다. */
  it('자산 상태 값 목록이 없으면 폐기를 잠근다', async () => {
    const { user } = renderScreen({
      respondCodeValues: () => jsonResponse(codeValuesResponse([])),
    });

    await selectRow(user, 'GA-03');

    await waitFor(() => {
      expect(
        within(detailPane()).getByRole('button', { name: t.retire.disposeConfirm }),
      ).toBeDisabled();
    });
    expect(within(detailPane()).queryByText(t.actionReasons.disposeUnavailable)).toBeNull();
  });

  /*
   * ⛔ 상세를 못 읽으면 확인 창이 그릴 대상이 없다 — 열어 두면 **눌러도 아무 일도 일어나지
   * 않고**, 사용자는 잘못 눌렀다고 여기고 다시 누른다. 모르면 잠그고 그 사실을 말한다.
   */
  /*
   * ⛔ 상세를 못 읽으면 확인 창이 그릴 대상이 없다 — 상세 자리에 실패 안내만 세우고
   * 두 처리 단추는 내지 않는다.
   */
  it('상세를 못 읽으면 두 처리 단추를 내지 않는다', async () => {
    const { user } = renderScreen({
      respondDetail: () => jsonResponse({ message: '서버 오류' }, { status: 500 }),
    });

    await selectRow(user, 'GA-03');

    expect(
      await within(detailPane()).findByText(messages.httpError.description),
    ).toBeInTheDocument();
    expect(
      within(detailPane()).queryByRole('button', { name: t.retire.deactivateConfirm }),
    ).not.toBeInTheDocument();
    expect(
      within(detailPane()).queryByRole('button', { name: t.retire.disposeConfirm }),
    ).not.toBeInTheDocument();
  });

  it('등록 · 수정 창에는 사용 중지·폐기가 없다', async () => {
    const { user } = renderScreen();

    await screen.findByRole('cell', { name: 'GA-01' });
    await user.click(screen.getByRole('button', { name: '계측기' }));
    const create = await screen.findByRole('dialog');
    expect(
      within(create).queryByRole('button', { name: t.retire.deactivateConfirm }),
    ).not.toBeInTheDocument();
    await user.click(within(create).getByRole('button', { name: messages.common.cancel }));

    const edit = await openEditOf(user, 'GA-03');
    expect(
      within(edit).queryByRole('button', { name: t.retire.deactivateConfirm }),
    ).not.toBeInTheDocument();
    expect(
      within(edit).queryByRole('button', { name: t.retire.disposeConfirm }),
    ).not.toBeInTheDocument();
  });

  /* ⭐ 폐기된 자산은 편집이 풀리지 않는다 — 열린 폼을 남기면 고칠 수 있다고 믿는다. */
  /* ⭐ 폐기된 자산은 기본 목록에서 빠진다 — 고르기를 풀어 상세에 남기지 않는다. */
  it('폐기가 끝나면 고르기를 푼다', async () => {
    const { user } = renderScreen();

    await selectRow(user, 'GA-03');
    await user.click(
      await within(detailPane()).findByRole('button', { name: t.retire.disposeConfirm }),
    );
    const confirm = await confirmDialog(t.retire.disposeTitle);
    await user.click(within(confirm).getByRole('button', { name: t.retire.disposeConfirm }));

    expect(await within(detailPane()).findByText(t.detail.selectTitle)).toBeInTheDocument();
  });

  /* 사용 중지는 다르다 — 중지된 계측기도 이름·주기는 계속 고칠 수 있다. */
  /* 사용 중지는 다르다 — 중지된 계측기도 계속 보고 고칠 수 있으니 상세가 남는다. */
  it('사용 중지가 끝나도 상세는 남는다', async () => {
    const { user } = renderScreen();

    await selectRow(user, 'GA-03');
    await user.click(
      await within(detailPane()).findByRole('button', { name: t.retire.deactivateConfirm }),
    );
    const confirm = await confirmDialog(t.retire.deactivateTitle);
    await user.click(within(confirm).getByRole('button', { name: t.retire.deactivateConfirm }));

    expect(await screen.findByText(messages.common.saved)).toBeInTheDocument();
    expect(
      within(detailPane()).getByRole('heading', { name: gaugeValid.equipmentName }),
    ).toBeInTheDocument();
  });

  it('실패하면 확인 창을 닫지 않고 이유를 보인다', async () => {
    const { user } = renderScreen({
      respondWrite: () => jsonResponse({ message: '서버 오류' }, { status: 500 }),
    });

    await selectRow(user, 'GA-03');
    await user.click(
      await within(detailPane()).findByRole('button', { name: t.retire.disposeConfirm }),
    );
    const confirm = await confirmDialog(t.retire.disposeTitle);
    await user.click(within(confirm).getByRole('button', { name: t.retire.disposeConfirm }));

    expect(await within(confirm).findByText(messages.httpError.description)).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: t.retire.disposeTitle })).toBeInTheDocument();
  });
});

describe('W-05-11 계측기 마스터 — 검교정 이력', () => {
  /* 이력은 수정 창이 아니라 상세 상자 아래에 선다(#369 사용자 지시). */
  const detailPane = () => screen.getByRole('region', { name: t.detail.title });
  const historyPane = () => within(detailPane()).getByRole('region', { name: t.history.title });

  const selectRow = async (user: ReturnType<typeof userEvent.setup>, code: string) => {
    await user.click(within(await rowOf(code)).getByText(code));
  };

  /*
   * ⭐ 계측기 전용 경로가 아니라 **보전 자원을 `equipmentId` 로 좁힌다** —
   * 계약이 「계측기는 설비의 한 종류라 `equipmentId` 그대로」라고 못박았다.
   */
  it('고른 계측기로 좁혀 이력을 조회한다', async () => {
    const { user, calibrationSent } = renderScreen();

    await selectRow(user, 'GA-03');

    await waitFor(() => {
      expect(calibrationSent).toHaveLength(1);
    });
    expect(calibrationSent[0]?.searchParams.get('equipmentId')).toBe('3003');
  });

  it('고르기 전에는 이력을 조회하지 않는다', async () => {
    const { calibrationSent } = renderScreen();

    await screen.findByRole('cell', { name: 'GA-01' });

    expect(calibrationSent).toHaveLength(0);
  });

  /* 계약에 정렬이 없으므로 **읽기 차례는 화면이 정한다** — 늦게 한 것이 위다. */
  it('실시일이 늦은 것을 위에 보인다', async () => {
    const { user } = renderScreen({
      respondCalibrations: () =>
        jsonResponse(
          calibrationsResponse([
            makeCalibration(9010, '2025-10-05'),
            makeCalibration(9011, '2026-01-05'),
          ]),
        ),
    });

    await selectRow(user, 'GA-03');

    await waitFor(() => {
      expect(within(historyPane()).getAllByRole('row')).toHaveLength(3);
    });

    const rows = within(historyPane()).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('2026-01-05');
    expect(rows[2]).toHaveTextContent('2025-10-05');
  });

  it('이력을 표로 보인다', async () => {
    const { user } = renderScreen();

    await selectRow(user, 'GA-03');

    await waitFor(() => {
      expect(within(historyPane()).getByRole('cell', { name: '한빛교정원' })).toBeInTheDocument();
    });
    expect(within(historyPane()).getByRole('cell', { name: 'CERT-1' })).toBeInTheDocument();
  });

  /* 구분 · 결과는 서버 코드값 이름으로 — 목록에 없는 코드는 지어내지 않고 코드 그대로. */
  it('구분 · 결과를 이름으로 풀고, 모르는 코드는 그대로 보인다', async () => {
    const { user } = renderScreen();

    await selectRow(user, 'GA-03');

    await waitFor(() => {
      expect(within(historyPane()).getAllByRole('cell', { name: '적합' }).length).toBe(2);
    });
    expect(within(historyPane()).getAllByRole('cell', { name: 'REGULAR' }).length).toBe(2);
  });

  it('없는 값은 빈칸이 아니라 「기록 없음」이라 말한다', async () => {
    const { user } = renderScreen();

    await selectRow(user, 'GA-03');

    await waitFor(() => {
      expect(
        within(historyPane()).getAllByRole('cell', { name: t.fields.notRecorded }).length,
      ).toBeGreaterThan(0);
    });
  });

  /* 기록은 이력 머리 [+ 검교정] 하나 — 읽기 전용 안내 문장은 두지 않는다(#360 · 2026-12-09 안 B). */
  it('이력 머리에 [+ 검교정] 단추 하나만 둔다', async () => {
    const { user } = renderScreen();

    await selectRow(user, 'GA-03');

    await waitFor(() => {
      expect(within(historyPane()).getAllByRole('button')).toHaveLength(1);
    });
    expect(within(historyPane()).getByRole('button', { name: t.history.add })).toBeEnabled();
  });

  it('이력이 없으면 그렇게 말한다', async () => {
    const { user } = renderScreen({
      respondCalibrations: () => jsonResponse(calibrationsResponse([])),
    });

    await selectRow(user, 'GA-03');

    expect(await within(historyPane()).findByText(t.history.emptyTitle)).toBeInTheDocument();
  });

  it('이력 조회가 실패해도 상세는 선다', async () => {
    const { user } = renderScreen({
      respondCalibrations: () => jsonResponse({ message: '서버 오류' }, { status: 500 }),
    });

    await selectRow(user, 'GA-03');

    expect(await within(historyPane()).findByText(t.history.loadFailed)).toBeInTheDocument();
    expect(within(detailPane()).getByText(t.fields.gaugeType)).toBeInTheDocument();
  });

  it('전체 건수를 알고 더 있으면 몇 건 중 몇 건인지 알린다', async () => {
    const { user } = renderScreen({
      respondCalibrations: () => jsonResponse(calibrationsResponse(calibrationItems, 42)),
    });

    await selectRow(user, 'GA-03');

    expect(await within(historyPane()).findByText(t.history.truncated(2, 42))).toBeInTheDocument();
  });

  /* ⛔ 「다 보여 주고 있다」고 말하지 않는다 — 이 응답만으로는 알 수 없다. */
  it('전체 건수를 모르는데 한 쪽이 꽉 찼으면 더 있을 수 있다고 알린다', async () => {
    const full = Array.from({ length: 20 }, (_unused, index) =>
      makeCalibration(9100 + index, '2026-01-05'),
    );
    const { user } = renderScreen({
      respondCalibrations: () => jsonResponse(calibrationsResponse(full)),
    });

    await selectRow(user, 'GA-03');

    expect(await within(historyPane()).findByText(t.history.mayHaveMore(20))).toBeInTheDocument();
  });

  it('등록 · 수정 창에는 이력 자리가 없다', async () => {
    const { user } = renderScreen();

    await screen.findByRole('cell', { name: 'GA-01' });
    await user.click(screen.getByRole('button', { name: '계측기' }));
    const create = await screen.findByRole('dialog');
    expect(within(create).queryByRole('region', { name: t.history.title })).not.toBeInTheDocument();
    await user.click(within(create).getByRole('button', { name: messages.common.cancel }));

    const edit = await openEditOf(user, 'GA-03');
    expect(within(edit).queryByRole('region', { name: t.history.title })).not.toBeInTheDocument();
  });
});

/* 상세에서 바로 남기는 검교정 기록(2026-12-09 사용자 결정 안 B — W-05-10 메뉴는 감춘 채). */
describe('W-05-11 계측기 마스터 — 검교정 기록', () => {
  const detailPane = () => screen.getByRole('region', { name: t.detail.title });
  const tr = t.record;

  const openRecord = async (user: ReturnType<typeof userEvent.setup>, code: string) => {
    await user.click(within(await rowOf(code)).getByRole('cell', { name: code }));
    await user.click(await within(detailPane()).findByRole('button', { name: t.history.add }));
    return screen.findByRole('dialog', { name: tr.title(code) });
  };

  const pick = async (
    user: ReturnType<typeof userEvent.setup>,
    dialog: HTMLElement,
    label: string,
    option: string,
  ) => {
    await user.click(within(dialog).getByRole('combobox', { name: label }));
    await user.click(await screen.findByRole('option', { name: option }));
  };

  it('검교정일은 오늘, 구분은 교정, 차기 예정일은 오늘 + 주기로 미리 채운다', async () => {
    const { user } = renderScreen();

    const dialog = await openRecord(user, 'GA-03');

    expect(within(dialog).getByRole('combobox', { name: tr.historyType })).toHaveTextContent(
      '교정',
    );
    expect(within(dialog).getByLabelText(tr.performedOn)).toHaveTextContent(TODAY);
    /* GA-03 은 3개월마다 — 2026-03-10 + 3개월. */
    expect(within(dialog).getByLabelText(tr.nextDueOn)).toHaveTextContent('2026-06-10');
  });

  it('저장하면 고른 계측기로 기록을 보내고 창을 닫는다', async () => {
    const { user, writes } = renderScreen();

    const dialog = await openRecord(user, 'GA-03');
    await pick(user, dialog, tr.result, '적합');
    await user.type(within(dialog).getByLabelText(tr.agencyName), '한빛교정원');
    await user.click(within(dialog).getByRole('button', { name: messages.common.save }));

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });
    const request = onlyWrite(writes);
    expect(request.method).toBe('POST');
    expect(request.headers.get('Idempotency-Key')).not.toBeNull();
    expect(await request.json()).toEqual({
      equipmentId: 3003,
      historyTypeCode: 'CALIBRATION',
      performedOn: TODAY,
      resultCode: 'PASS',
      agencyName: '한빛교정원',
      nextDueOn: '2026-06-10',
      blocksUse: false,
    });
    expect(await screen.findByText(tr.saved)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('결과를 고르지 않으면 보내지 않고 그 칸에 알린다', async () => {
    const { user, writes } = renderScreen();

    const dialog = await openRecord(user, 'GA-03');
    await user.click(within(dialog).getByRole('button', { name: messages.common.save }));

    expect(await within(dialog).findByText(t.validation.resultRequired)).toBeInTheDocument();
    expect(writes).toHaveLength(0);
  });

  /* 기관 · 성적서 · 차기 예정일은 교정에만 뜻이 있다 — 점검은 이력만 남는다(서버 규칙). */
  it('점검을 고르면 기관 · 성적서 · 차기 예정일을 감추고 보내지 않는다', async () => {
    const { user, writes } = renderScreen();

    const dialog = await openRecord(user, 'GA-03');
    await pick(user, dialog, tr.historyType, '점검');

    expect(within(dialog).queryByLabelText(tr.agencyName)).toBeNull();
    expect(within(dialog).queryByLabelText(tr.nextDueOn)).toBeNull();

    await pick(user, dialog, tr.result, '적합');
    await user.click(within(dialog).getByRole('button', { name: messages.common.save }));

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });
    const body = (await onlyWrite(writes).json()) as Record<string, unknown>;
    expect(body.historyTypeCode).toBe('CHECK');
    expect(body).not.toHaveProperty('nextDueOn');
  });

  it('부적합으로 기록하면 사용 중지를 권하는 알림을 띄운다', async () => {
    const { user } = renderScreen({
      respondCalibrationWrite: () =>
        jsonResponse(makeCalibration(9999, TODAY, { resultCode: 'FAIL' }), { status: 201 }),
    });

    const dialog = await openRecord(user, 'GA-03');
    await pick(user, dialog, tr.result, '부적합');
    await user.click(within(dialog).getByRole('button', { name: messages.common.save }));

    expect(await screen.findByText(tr.savedFail)).toBeInTheDocument();
  });

  it('폐기된 계측기에는 기록 단추가 잠긴다', async () => {
    const gone = makeGauge(3041, 'GA-41', { statusCode: 'DISPOSED' });
    const { user } = renderScreen({
      respondGauges: () => jsonResponse(gaugesResponse([...gaugeItems, gone])),
      respondDetail: () => jsonResponse(gaugeDetail(gone), { headers: { ETag: '9' } }),
    });

    await user.click(within(await rowOf('GA-41')).getByRole('cell', { name: 'GA-41' }));

    expect(await within(detailPane()).findByRole('button', { name: t.history.add })).toBeDisabled();
  });
});
