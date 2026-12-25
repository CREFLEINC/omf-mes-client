import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { SessionProvider } from '../../patterns/session';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import {
  codeValuesOfGroup,
  codeValuesResponse,
  labelIssuedCode,
  plantsResponse,
  toolDetail,
  toolItems,
  toolNotRequired,
  toolsResponse,
} from './fixtures';
import { ToolMasterScreen } from './screen';

const t = messages.toolMaster;

const isPath = (request: Request, pathname: string): boolean =>
  new URL(request.url).pathname === pathname;

interface RenderOptions {
  respondTools?: (request: Request) => Response;
  respondPlants?: () => Response;
  respondCodeValues?: () => Response;
  respondDetail?: (request: Request) => Response;
  respondWrite?: (request: Request) => Response;
  respondImport?: (request: Request) => Response;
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

  const writes: Request[] = [];

  const defaultDetail = (request: Request): Response => {
    const found = toolItems.find((item) => item.moldId === idOf(request));

    return found === undefined
      ? jsonResponse({ message: '없는 툴' }, { status: 404 })
      : jsonResponse(toolDetail(found), { headers: { ETag: '9' } });
  };

  const fetch = createStubFetch([
    {
      match: (request) => isPath(request, '/mdm/molds:import'),
      respond: (request) => {
        writes.push(request.clone());

        return (options.respondImport ?? (() => jsonResponse({ succeeded: 2, failed: [] })))(
          request,
        );
      },
    },
    {
      match: (request) => isPath(request, '/mdm/molds') && request.method !== 'GET',
      respond: (request) => {
        writes.push(request.clone());

        return (options.respondWrite ?? (() => jsonResponse(toolNotRequired, { status: 201 })))(
          request,
        );
      },
    },
    {
      match: (request) => isPath(request, '/mdm/molds'),
      respond: (request) => {
        sent.push(new URL(request.url));

        return (options.respondTools ?? (() => jsonResponse(toolsResponse())))(request);
      },
    },
    {
      match: (request) =>
        new URL(request.url).pathname.startsWith('/mdm/molds/') && request.method !== 'GET',
      respond: (request) => {
        writes.push(request.clone());

        return (options.respondWrite ?? (() => jsonResponse(toolNotRequired)))(request);
      },
    },
    {
      match: (request) => new URL(request.url).pathname.startsWith('/mdm/molds/'),
      respond: (request) => (options.respondDetail ?? defaultDetail)(request),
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
        codeValueSent.push(new URL(request.url));

        return (
          options.respondCodeValues ??
          ((req: Request) =>
            jsonResponse(
              codeValuesResponse(
                codeValuesOfGroup(new URL(req.url).searchParams.get('codeGroupCode')),
              ),
            ))
        )(request);
      },
    },
  ]);

  const user = userEvent.setup();
  const view = renderWithProviders(
    <SessionProvider>
      <ToolMasterScreen />
    </SessionProvider>,
    { session: null, fetch },
  );

  return { ...view, user, sent, plantSent, codeValueSent, writes };
};

const listPane = () => screen.getByRole('region', { name: t.paneTitle });
const filterBox = () => screen.getByRole('region', { name: messages.common.paneList.filter });

const openMore = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(
    within(filterBox()).getByRole('button', { name: messages.common.filterMore.open }),
  );
};

describe('W-05-13 툴 마스터 — 목록', () => {
  it('코드 그룹을 이름으로 부른다 — 정수 식별자를 싣지 않는다', async () => {
    const { codeValueSent } = renderScreen();

    await screen.findByRole('cell', { name: 'TL-01' });

    const groups = codeValueSent.map((url) => url.searchParams.get('codeGroupCode'));

    expect(groups).toContain('EQUIPMENT_STATUS');
    expect(codeValueSent.every((url) => url.searchParams.get('includeInactive') === 'true')).toBe(
      true,
    );
    expect(groups).toContain('TOOL_TYPE');
    expect(codeValueSent.every((url) => url.searchParams.get('codeGroupId') === null)).toBe(true);
  });

  it('공장을 받아 올 때 문 닫은 것까지 함께 받는다', async () => {
    const { plantSent } = renderScreen();

    await screen.findByRole('cell', { name: 'TL-01' });

    expect(plantSent.at(-1)?.searchParams.get('includeInactive')).toBe('true');
  });
});

describe('W-05-13 툴 마스터 — 조회 조건', () => {
  it('검색어를 서버 조건으로 싣는다', async () => {
    const { user, sent } = renderScreen();

    await screen.findByRole('cell', { name: 'TL-01' });
    await user.type(within(filterBox()).getByLabelText(t.filters.searchLabel), '프레스{Enter}');

    await waitFor(() => {
      expect(sent.at(-1)?.searchParams.get('q')).toBe('프레스');
    });
  });

  it('공장을 서버 조건으로 싣는다', async () => {
    const { user, sent } = renderScreen();

    await screen.findByRole('cell', { name: 'TL-01' });
    await user.click(within(filterBox()).getByRole('combobox', { name: t.fields.plant }));
    await user.click(await screen.findByRole('option', { name: '제2공장' }));
    await user.click(within(filterBox()).getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect(sent.at(-1)?.searchParams.get('plantId')).toBe('12');
    });
  });

  it('적정타수 없는 것만 조건을 서버로 보낸다', async () => {
    const { user, sent } = renderScreen();

    await screen.findByRole('cell', { name: 'TL-01' });
    await openMore(user);
    await user.click(
      within(filterBox()).getByRole('checkbox', { name: t.filters.guaranteedMissingOnly }),
    );

    await waitFor(() => {
      expect(sent.at(-1)?.searchParams.get('guaranteedShotCountMissing')).toBe('true');
    });
  });

  it('예방보전 도래만 조건을 서버로 보낸다', async () => {
    const { user, sent } = renderScreen();

    await screen.findByRole('cell', { name: 'TL-01' });
    await openMore(user);
    await user.click(within(filterBox()).getByRole('checkbox', { name: t.filters.pmDueOnly }));

    await waitFor(() => {
      expect(sent.at(-1)?.searchParams.get('pmDueOnly')).toBe('true');
    });
  });

  it('끈 조건은 아예 싣지 않는다', async () => {
    const { sent } = renderScreen();

    await screen.findByRole('cell', { name: 'TL-01' });

    expect(sent.at(-1)?.searchParams.get('guaranteedShotCountMissing')).toBeNull();
    expect(sent.at(-1)?.searchParams.get('pmDueOnly')).toBeNull();
  });

  it('처음에는 사용 중인 것만 조회한다', async () => {
    const { sent } = renderScreen();

    await screen.findByRole('cell', { name: 'TL-01' });

    expect(sent.at(-1)?.searchParams.get('includeInactive')).toBe('false');
  });

  it('미사용 포함을 켜면 조건이 함께 나간다', async () => {
    const { user, sent } = renderScreen();

    await screen.findByRole('cell', { name: 'TL-01' });
    await openMore(user);
    await user.click(
      within(filterBox()).getByRole('checkbox', { name: messages.common.includeInactive }),
    );

    await waitFor(() => {
      expect(sent.at(-1)?.searchParams.get('includeInactive')).toBe('true');
    });
  });

  it('처음 차례는 코드 순이다', async () => {
    const { sent } = renderScreen();

    await screen.findByRole('cell', { name: 'TL-01' });

    expect(sent.at(-1)?.searchParams.get('sort')).toBe('CODE');
  });

  it('정렬을 고르면 곧바로 서버 조건이 바뀐다', async () => {
    const { user, sent } = renderScreen();

    await screen.findByRole('cell', { name: 'TL-01' });
    await openMore(user);
    await user.click(within(filterBox()).getByRole('combobox', { name: t.filters.sortLabel }));
    await user.click(await screen.findByRole('option', { name: t.filters.sort.shotUsageDesc }));

    await waitFor(() => {
      expect(sent.at(-1)?.searchParams.get('sort')).toBe('SHOT_USAGE_DESC');
    });
  });

  it('도래만을 켠 뒤 검색어로 조회해도 도래만이 유지된다', async () => {
    const { user, sent } = renderScreen();

    await screen.findByRole('cell', { name: 'TL-01' });
    await openMore(user);
    await user.click(within(filterBox()).getByRole('checkbox', { name: t.filters.pmDueOnly }));

    await waitFor(() => {
      expect(sent.at(-1)?.searchParams.get('pmDueOnly')).toBe('true');
    });

    await user.type(within(filterBox()).getByLabelText(t.filters.searchLabel), '프레스');
    await user.click(within(filterBox()).getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect(sent.at(-1)?.searchParams.get('q')).toBe('프레스');
    });
    expect(sent.at(-1)?.searchParams.get('pmDueOnly')).toBe('true');
    expect(within(filterBox()).getByRole('checkbox', { name: t.filters.pmDueOnly })).toBeChecked();
  });

  it('정렬을 바꾼 뒤 검색어로 조회해도 정렬이 유지된다', async () => {
    const { user, sent } = renderScreen();

    await screen.findByRole('cell', { name: 'TL-01' });
    await openMore(user);
    await user.click(within(filterBox()).getByRole('combobox', { name: t.filters.sortLabel }));
    await user.click(await screen.findByRole('option', { name: t.filters.sort.nextPmAsc }));

    await waitFor(() => {
      expect(sent.at(-1)?.searchParams.get('sort')).toBe('NEXT_PM_ASC');
    });

    await user.type(within(filterBox()).getByLabelText(t.filters.searchLabel), '프레스{Enter}');

    await waitFor(() => {
      expect(sent.at(-1)?.searchParams.get('q')).toBe('프레스');
    });
    expect(sent.at(-1)?.searchParams.get('sort')).toBe('NEXT_PM_ASC');
  });

  it('칩으로 도래만 조건을 거둔다', async () => {
    const { user, sent } = renderScreen();

    await screen.findByRole('cell', { name: 'TL-01' });
    await openMore(user);
    await user.click(within(filterBox()).getByRole('checkbox', { name: t.filters.pmDueOnly }));
    await user.click(
      within(filterBox()).getByRole('button', { name: messages.common.filterMore.close }),
    );

    await user.click(await screen.findByRole('button', { name: t.filters.chipRemovePmDue }));

    await waitFor(() => {
      expect(sent.at(-1)?.searchParams.get('pmDueOnly')).toBeNull();
    });
  });

  it('초기화는 즉시 적용된 조건까지 되돌린다', async () => {
    const { user, sent } = renderScreen();

    await screen.findByRole('cell', { name: 'TL-01' });
    await openMore(user);
    await user.click(within(filterBox()).getByRole('checkbox', { name: t.filters.pmDueOnly }));

    await waitFor(() => {
      expect(sent.at(-1)?.searchParams.get('pmDueOnly')).toBe('true');
    });

    await user.click(within(filterBox()).getByRole('button', { name: messages.common.reset }));

    await waitFor(() => {
      expect(sent.at(-1)?.searchParams.get('pmDueOnly')).toBeNull();
    });
    expect(
      within(filterBox()).getByRole('checkbox', { name: t.filters.pmDueOnly }),
    ).not.toBeChecked();
  });
});

describe('W-05-13 툴 마스터 — 빈 상태와 실패', () => {
  it('「다시 시도」가 조회를 다시 낸다', async () => {
    const { user, sent } = renderScreen({
      respondTools: () => jsonResponse({ message: '서버 오류' }, { status: 500 }),
    });

    await user.click(await screen.findByRole('button', { name: messages.common.retry }));

    await waitFor(() => {
      expect(sent.length).toBeGreaterThan(1);
    });
  });

  it('처음에는 첫 쪽 100건을 묻는다', async () => {
    const { sent } = renderScreen();

    await screen.findByRole('cell', { name: 'TL-01' });
    expect(sent.at(-1)?.searchParams.get('page')).toBe('1');
    expect(sent.at(-1)?.searchParams.get('size')).toBe('100');
  });

  it('다음 쪽을 누르면 그 쪽을 서버에 묻는다', async () => {
    const { user, sent } = renderScreen({
      respondTools: (request) => {
        const page = Number(new URL(request.url).searchParams.get('page'));
        return jsonResponse({ items: toolItems, page: { page, size: 20, total: 45 } });
      },
    });

    await screen.findByRole('cell', { name: 'TL-01' });
    await user.click(within(listPane()).getByRole('button', { name: '다음' }));

    await waitFor(() => {
      expect(sent.at(-1)?.searchParams.get('page')).toBe('2');
    });
  });

  it('조건을 바꿔 조회하면 첫 쪽으로 돌아간다', async () => {
    const { user, sent } = renderScreen({
      respondTools: (request) => {
        const page = Number(new URL(request.url).searchParams.get('page'));
        return jsonResponse({ items: toolItems, page: { page, size: 20, total: 45 } });
      },
    });

    await screen.findByRole('cell', { name: 'TL-01' });
    await user.click(within(listPane()).getByRole('button', { name: '다음' }));
    await waitFor(() => {
      expect(sent.at(-1)?.searchParams.get('page')).toBe('2');
    });

    await user.type(within(filterBox()).getByLabelText(t.filters.searchLabel), 'TL{Enter}');

    await waitFor(() => {
      expect(sent.at(-1)?.searchParams.get('q')).toBe('TL');
    });
    expect(sent.at(-1)?.searchParams.get('page')).toBe('1');
  });
});

const formDialog = () => screen.getByRole('dialog');

const detailPane = () => screen.getByRole('region', { name: t.detail.title });

const pickTool = async (user: ReturnType<typeof userEvent.setup>, code: string): Promise<void> => {
  await user.click(await screen.findByRole('button', { name: code }));
  await within(detailPane()).findByRole('button', { name: t.detail.edit });
};

const openEditOf = async (
  user: ReturnType<typeof userEvent.setup>,
  code: string,
): Promise<void> => {
  await pickTool(user, code);
  await user.click(within(detailPane()).getByRole('button', { name: t.detail.edit }));
  await screen.findByRole('dialog', { name: t.form.editTitle });
};

const openCreate = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await screen.findByRole('cell', { name: 'TL-01' });
  await user.click(screen.getByRole('button', { name: t.actions.addToolTarget }));
  await screen.findByRole('dialog', { name: t.form.createTitle });
};

describe('W-05-13 툴 마스터 — 저장', () => {
  it('등록은 멱등 키만 싣고 잠금 토큰은 싣지 않는다', async () => {
    const { user, writes } = renderScreen();

    await openCreate(user);
    await user.type(screen.getByRole('textbox', { name: /툴코드/ }), 'TL-90');
    await user.type(screen.getByRole('textbox', { name: /툴명/ }), '신규 금형');
    await user.click(within(formDialog()).getByRole('combobox', { name: /공장/ }));
    await user.click(await screen.findByRole('option', { name: '제1공장' }));
    await user.click(within(formDialog()).getByRole('combobox', { name: /도구 유형/ }));
    await user.click(await screen.findByRole('option', { name: '금형' }));
    await user.click(screen.getByRole('button', { name: messages.common.save }));

    await waitFor(() => {
      expect(writes.length).toBe(1);
    });

    const request = onlyWrite(writes);

    expect(request.method).toBe('POST');
    expect(request.headers.get('Idempotency-Key')).not.toBeNull();
    expect(request.headers.get('If-Match')).toBeNull();
    expect(await request.json()).toMatchObject({
      moldCode: 'TL-90',
      plantId: 11,
      cavityCount: 1,
      toolTypeCode: 'MOLD',
    });
  });

  it('수정은 상세가 준 잠금 토큰을 그대로 싣는다', async () => {
    const { user, writes } = renderScreen();

    await openEditOf(user, 'TL-01');
    await user.click(screen.getByRole('button', { name: messages.common.save }));

    await waitFor(() => {
      expect(writes.length).toBe(1);
    });

    const request = onlyWrite(writes);

    expect(request.method).toBe('PUT');
    expect(request.headers.get('If-Match')).toBe('9');
    expect(request.headers.get('Idempotency-Key')).not.toBeNull();
  });

  it('수정 본문에 공장을 싣지 않는다', async () => {
    const { user, writes } = renderScreen();

    await openEditOf(user, 'TL-01');
    await user.click(screen.getByRole('button', { name: messages.common.save }));

    await waitFor(() => {
      expect(writes.length).toBe(1);
    });

    expect(await onlyWrite(writes).json()).not.toHaveProperty('plantId');
  });

  it('코드가 잠겨 있으면 본문에 코드를 싣지 않는다', async () => {
    const { user, writes } = renderScreen({
      respondDetail: () =>
        jsonResponse(toolDetail(toolNotRequired, { editability: labelIssuedCode }), {
          headers: { ETag: '9' },
        }),
    });

    await openEditOf(user, 'TL-01');
    await user.click(screen.getByRole('button', { name: messages.common.save }));

    await waitFor(() => {
      expect(writes.length).toBe(1);
    });

    expect(await onlyWrite(writes).json()).not.toHaveProperty('moldCode');
  });

  it('검증에 걸리면 저장이 나가지 않는다', async () => {
    const { user, writes } = renderScreen();

    await openEditOf(user, 'TL-01');
    await user.clear(screen.getByRole('textbox', { name: /툴명/ }));
    await user.click(screen.getByRole('button', { name: messages.common.save }));

    expect(await screen.findByText(t.validation.required)).toBeInTheDocument();
    expect(writes.length).toBe(0);
  });

  it('저장에 성공하면 창이 닫히고 목록을 다시 읽는다', async () => {
    const { user, sent } = renderScreen();

    await openEditOf(user, 'TL-01');
    const before = sent.length;
    await user.click(screen.getByRole('button', { name: messages.common.save }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(sent.length).toBeGreaterThan(before);
    });
  });
});

const openRetire = async (
  user: ReturnType<typeof userEvent.setup>,
  code: string,
  action: 'deactivate' | 'dispose',
): Promise<void> => {
  await pickTool(user, code);
  await user.click(
    within(detailPane()).getByRole('button', {
      name: action === 'dispose' ? t.retire.disposeConfirm : t.retire.deactivateConfirm,
    }),
  );
  await screen.findByRole('dialog', {
    name: action === 'dispose' ? t.retire.disposeTitle : t.retire.deactivateTitle,
  });
};

const confirmDialog = () => screen.getAllByRole('dialog').at(-1) as HTMLElement;

describe('W-05-13 툴 마스터 — 사용 중지·폐기', () => {
  it('사용 중지가 잠금 토큰과 멱등 키를 싣고 나간다', async () => {
    const { user, writes } = renderScreen();

    await openRetire(user, 'TL-01', 'deactivate');
    await user.click(
      within(confirmDialog()).getByRole('button', { name: t.retire.deactivateConfirm }),
    );

    await waitFor(() => {
      expect(writes.length).toBe(1);
    });

    const request = onlyWrite(writes);

    expect(new URL(request.url).pathname).toBe('/mdm/molds/7001:deactivate');
    expect(request.headers.get('If-Match')).toBe('9');
    expect(request.headers.get('Idempotency-Key')).not.toBeNull();
  });

  it('폐기가 폐기 경로로 나간다', async () => {
    const { user, writes } = renderScreen();

    await openRetire(user, 'TL-01', 'dispose');
    await user.click(
      within(confirmDialog()).getByRole('button', { name: t.retire.disposeConfirm }),
    );

    await waitFor(() => {
      expect(writes.length).toBe(1);
    });

    expect(new URL(onlyWrite(writes).url).pathname).toBe('/mdm/molds/7001:dispose');
  });
});

const excelFile = (name = 'tools.xlsx'): File =>
  new File(['자료'], name, {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });

const openImport = async (
  user: ReturnType<typeof userEvent.setup>,
  selectPlant = true,
): Promise<void> => {
  await screen.findByRole('cell', { name: 'TL-01' });
  await user.click(within(filterBox()).getByRole('button', { name: t.actions.importTools }));
  await screen.findByRole('dialog', { name: t.import.title });

  if (selectPlant) {
    await user.click(screen.getByRole('combobox', { name: t.import.plantLabel }));
    await user.click(await screen.findByRole('option', { name: '제1공장' }));
  }
};

describe('W-05-13 툴 마스터 — 엑셀 올리기', () => {
  it('파일을 multipart 로 싣고 멱등 키를 붙인다', async () => {
    const { user, writes } = renderScreen();

    await openImport(user);
    await user.upload(screen.getByLabelText(t.import.fileLabel), excelFile('대장.xlsx'));
    await user.click(screen.getByRole('button', { name: t.import.submit }));

    await waitFor(() => {
      expect(writes.length).toBe(1);
    });

    const request = onlyWrite(writes);

    expect(request.method).toBe('POST');
    expect(request.headers.get('Idempotency-Key')).not.toBeNull();
    expect(request.headers.get('If-Match')).toBeNull();

    expect(request.headers.get('Content-Type')).toMatch(/^multipart\/form-data;/);
    const multipartBody = await request.text();
    expect(multipartBody).toContain('name="file"');
    expect(multipartBody).toContain('name="plantId"');
  });

  it('성공하면 목록을 다시 읽는다', async () => {
    const { user, sent } = renderScreen();

    await openImport(user);
    const before = sent.length;
    await user.upload(screen.getByLabelText(t.import.fileLabel), excelFile());
    await user.click(screen.getByRole('button', { name: t.import.submit }));
    await screen.findByText(t.import.succeeded(2));

    await waitFor(() => {
      expect(sent.length).toBeGreaterThan(before);
    });
  });
});
