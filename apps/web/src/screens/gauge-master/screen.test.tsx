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
import { CALIBRATION_WORDS } from './calibration-badge';
import type { CodeValue } from './code-options';
import { GaugeMasterScreen } from './screen';
import { GAUGE_STATE_WORDS } from './status-chip';
import type { Equipment } from './types';

const t = messages.gaugeMaster;

const codeValuesFor = (codeGroupCode: string | null): CodeValue[] => {
  if (codeGroupCode === 'CYCLE_TYPE') return cycleCodeValues;
  if (codeGroupCode === 'CALIBRATION_HISTORY_TYPE') return historyTypeCodeValues;
  if (codeGroupCode === 'CALIBRATION_RESULT') return resultCodeValues;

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

const onlyWrite = (writes: readonly Request[]): Request => {
  const [first] = writes;

  if (first === undefined) throw new Error('나간 쓰기가 없습니다.');

  return first;
};

const idOf = (request: Request): number => Number(new URL(request.url).pathname.split('/').at(-1));

const renderScreen = (options: RenderOptions = {}) => {
  const sent: URL[] = [];
  const codeValueSent: URL[] = [];
  const plantSent: URL[] = [];
  const calibrationSent: URL[] = [];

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
const filterPane = () => screen.getByRole('region', { name: messages.common.paneList.filter });

const pickStatus = async (user: ReturnType<typeof userEvent.setup>, label: string) => {
  await user.click(within(filterPane()).getByRole('combobox', { name: t.filters.statusLabel }));
  await user.click(await screen.findByRole('option', { name: label }));
};

const pickOverdue = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(
    within(filterPane()).getByRole('combobox', { name: t.filters.calibrationLabel }),
  );
  await user.click(await screen.findByRole('option', { name: t.filters.calibrationOverdue }));
};

const openEditOf = async (user: ReturnType<typeof userEvent.setup>, code: string) => {
  await user.click(within(await rowOf(code)).getByRole('cell', { name: code }));
  await user.click(await screen.findByRole('button', { name: t.actions.editRow(code) }));
  return screen.findByRole('dialog');
};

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

  it('검교정을 네 모양으로 갈라 그린다 — 대상 아님·이력 없음·유효·만료', async () => {
    renderScreen();

    expect(
      within(await rowOf('GA-01')).getByText(CALIBRATION_WORDS.notRequired),
    ).toBeInTheDocument();
    expect(within(await rowOf('GA-02')).getByText(t.calibration.never)).toBeInTheDocument();
    expect(within(await rowOf('GA-03')).getByText(t.calibration.valid(26))).toBeInTheDocument();
    expect(within(await rowOf('GA-04')).getByText(CALIBRATION_WORDS.expired)).toBeInTheDocument();
  });

  it('「대상 아님」과 「이력 없음」은 다른 말이다', () => {
    expect(t.calibration.notRequired).not.toBe(t.calibration.never);
  });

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

    expect(within(await rowOf('GA-60')).getByText(GAUGE_STATE_WORDS.active)).toBeInTheDocument();
    expect(within(await rowOf('GA-61')).getByText(GAUGE_STATE_WORDS.inactive)).toBeInTheDocument();
    expect(within(await rowOf('GA-62')).getByText(GAUGE_STATE_WORDS.disposed)).toBeInTheDocument();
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

  it('목록에 공장 칸을 두지 않는다', async () => {
    renderScreen();

    await rowOf('GA-01');

    expect(
      within(listPane()).queryByRole('columnheader', { name: /공장/ }),
    ).not.toBeInTheDocument();
  });

  it('공장을 받아 올 때 문 닫은 것까지 함께 받는다', async () => {
    const { plantSent } = renderScreen();

    await screen.findByRole('cell', { name: 'GA-01' });

    expect(plantSent.at(-1)?.searchParams.get('includeInactive')).toBe('true');
  });

  it('문 닫은 공장은 고를 목록에 내지 않는다', async () => {
    const { user } = renderScreen({
      respondPlants: () => jsonResponse(plantsResponse([...plantItems, closedPlant])),
    });

    await screen.findByRole('cell', { name: 'GA-01' });
    await user.click(within(filterPane()).getByRole('combobox', { name: t.fields.plant }));

    expect(await screen.findByRole('option', { name: '제1공장' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /제3공장/ })).not.toBeInTheDocument();
  });

  it('유형을 고르지 않으면 계열 전체를 조건으로 싣는다', async () => {
    const { sent } = renderScreen();

    await screen.findByRole('cell', { name: 'GA-01' });

    await waitFor(() => {
      expect(sent.map((url) => url.searchParams.get('equipmentTypeCode'))).toContain(
        'CALIPER,MICROMETER,GAUGE',
      );
    });
  });

  it('유형 목록을 받기 전에는 목록을 조회하지 않는다', async () => {
    const { sent } = renderScreen({
      respondCodeValues: () => jsonResponse({ errors: [] }, { status: 500 }),
    });

    expect(await screen.findByRole('button', { name: messages.common.retry })).toBeInTheDocument();
    expect(sent).toHaveLength(0);
  });

  it('유형 목록을 못 받으면 왜 못 여는지 말한다', async () => {
    renderScreen({ respondCodeValues: () => jsonResponse({ errors: [] }, { status: 500 }) });

    expect(await screen.findByRole('button', { name: messages.common.retry })).toBeInTheDocument();
  });

  it('그룹 값을 아직 못 받았으면 조건을 싣지 않는다', async () => {
    const { sent } = renderScreen({
      respondCodeValues: () => jsonResponse(codeValuesResponse([])),
    });

    await screen.findByRole('cell', { name: 'GA-01' });

    expect(sent.every((url) => url.searchParams.get('equipmentTypeCode') === null)).toBe(true);
  });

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

    expect(sent.some((url) => url.searchParams.get('includeInactive') === 'false')).toBe(true);
  });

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

  it('검교정 대상이 아니면 주기 칸을 감춘다', async () => {
    const { user } = renderScreen();

    await openEdit(user, 'GA-01');

    expect(within(form()).getByRole('combobox', { name: t.fields.calibration })).toHaveTextContent(
      t.form.calibrationNotTarget,
    );
    expect(within(form()).queryByLabelText(/검교정 주기 간격/)).toBeNull();
    expect(within(form()).queryByRole('combobox', { name: /검교정 주기 단위/ })).toBeNull();
  });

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

  it('걸려 있는 주기 단위가 코드 목록에 없어도 칸이 그 값을 보인다', async () => {
    const { user } = renderScreen({
      respondCodeValues: () =>
        jsonResponse(codeValuesResponse([makeCodeValue('OTHER', '다른 값')])),
    });

    await openEdit(user, 'GA-03');
    await user.click(within(form()).getByRole('combobox', { name: /검교정 주기 단위/ }));

    expect(await screen.findByRole('option', { name: 'MONTH' })).toBeInTheDocument();
  });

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

  it('등록은 POST 로 나가고 잠금 토큰을 싣지 않는다', async () => {
    const { user, writes } = renderScreen();

    await screen.findByRole('cell', { name: 'GA-01' });
    await user.click(screen.getByRole('button', { name: '계측기' }));

    await user.type(within(form()).getByLabelText(/계측기번호/), 'GA-77');
    await user.type(within(form()).getByLabelText(/계측기명/), '새 계측기');
    await user.click(within(form()).getByRole('combobox', { name: /공장/ }));
    await user.click(await screen.findByRole('option', { name: '제1공장' }));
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
  it('저장이 나가는 중에 Escape 로 나가도 그 저장의 결과가 사라지지 않는다', async () => {
    const user = userEvent.setup();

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

    await waitFor(() => {
      expect(within(dialog).getByRole('button', { name: messages.common.save })).toBeDisabled();
    });
    await user.keyboard('{Escape}');

    releaseWrite();

    expect(await screen.findByText(messages.common.saved)).toBeInTheDocument();
  });
});

describe('W-05-11 계측기 마스터 — 사용 중지·폐기', () => {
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
  const detailPane = () => screen.getByRole('region', { name: t.detail.title });
  const historyPane = () => within(detailPane()).getByRole('region', { name: t.history.title });

  const selectRow = async (user: ReturnType<typeof userEvent.setup>, code: string) => {
    await user.click(within(await rowOf(code)).getByText(code));
  };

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
