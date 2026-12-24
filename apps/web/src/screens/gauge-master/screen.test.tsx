import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { SessionProvider } from '../../patterns/session';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import {
  TODAY,
  codeValuesResponse,
  cycleCodeValues,
  gaugeDetail,
  gaugeItems,
  gaugeNotRequired,
  historyTypeCodeValues,
  resultCodeValues,
  calibrationsResponse,
  gaugesResponse,
  makeCalibration,
  lockedCode,
  makeCodeValue,
  makeGauge,
  plantsResponse,
  statusCodeValues,
  typeCodeValues,
  uomsResponse,
} from './fixtures';
import type { CodeValue } from './code-options';
import { GaugeMasterScreen } from './screen';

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

  it('공장을 받아 올 때 문 닫은 것까지 함께 받는다', async () => {
    const { plantSent } = renderScreen();

    await screen.findByRole('cell', { name: 'GA-01' });

    expect(plantSent.at(-1)?.searchParams.get('includeInactive')).toBe('true');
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

  it('검색어를 서버 조건으로 싣는다', async () => {
    const { user, sent } = renderScreen();

    await screen.findByRole('cell', { name: 'GA-01' });
    await user.type(within(filterPane()).getByLabelText(t.filters.searchLabel), '캘리퍼{Enter}');

    await waitFor(() => {
      expect(sent.at(-1)?.searchParams.get('q')).toBe('캘리퍼');
    });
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

  it('주기 단위 코드 그룹을 이름으로 부른다', async () => {
    const { user, codeValueSent } = renderScreen();

    await openEdit(user, 'GA-03');

    await waitFor(() => {
      expect(codeValueSent.map((url) => url.searchParams.get('codeGroupCode'))).toContain(
        'CYCLE_TYPE',
      );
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

  it('상세를 못 읽으면 수정 창을 열 길이 없다', async () => {
    const { user, writes } = renderScreen({
      respondDetail: () => jsonResponse({ message: '서버 오류' }, { status: 500 }),
    });

    await user.click(within(await rowOf('GA-03')).getByRole('cell', { name: 'GA-03' }));

    expect(await screen.findByText(messages.httpError.description)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.actions.editRow('GA-03') })).toBeNull();
    expect(writes).toHaveLength(0);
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
});
