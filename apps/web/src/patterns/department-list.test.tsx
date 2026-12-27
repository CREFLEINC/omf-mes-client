import { screen, waitFor } from '@testing-library/react';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';

import { jsonResponse, renderWithProviders, type StubFetch } from '../test/api-harness';
import { useApiClient } from './api-context';
import { fetchDepartmentList } from './department-list';
import { fetchShiftList, type ShiftListFilter } from './shift-list';

const DEPARTMENTS = [
  { departmentId: 31, departmentCode: 'DA', departmentName: '가 부서', isActive: true },
  { departmentId: 32, departmentCode: 'DB', departmentName: '나 부서', isActive: false },
];

const SHIFTS = [
  { shiftId: 41, plantId: 11, shiftCode: 'SA', shiftName: '주간', isActive: true },
  { shiftId: 42, plantId: 12, shiftCode: 'SB', shiftName: '야간', isActive: false },
];

const masterServer = (): { fetch: StubFetch; seen: string[] } => {
  const seen: string[] = [];

  return {
    seen,
    fetch: (request) => {
      const url = new URL(request.url);
      const master = url.pathname.endsWith('/mdm/departments') ? 'departments' : 'shifts';
      const withInactive = url.searchParams.get('includeInactive') === 'true';
      const plantId = url.searchParams.get('plantId');
      const rows: { isActive: boolean; plantId?: number }[] =
        master === 'departments' ? DEPARTMENTS : SHIFTS;
      const items = rows.filter(
        (row) =>
          (withInactive || row.isActive) && (plantId === null || String(row.plantId) === plantId),
      );
      seen.push(`${master}${url.search}`);

      return Promise.resolve(
        jsonResponse({ items, page: { page: 1, size: 200, total: items.length } }),
      );
    },
  };
};

const DepartmentCodes = ({
  name,
  includeInactive,
}: {
  name: string;
  includeInactive: boolean;
}): ReactNode => {
  const { client } = useApiClient();
  const departments = useQuery({
    queryKey: [name, 'departments'] as const,
    queryFn: async (context) =>
      (await fetchDepartmentList(context, client, { includeInactive })).items.map(
        (department) => department.departmentCode,
      ),
  });

  return <output aria-label={name}>{departments.data?.join(',') ?? 'none'}</output>;
};

const ShiftCodes = ({ name, filter }: { name: string; filter: ShiftListFilter }): ReactNode => {
  const { client } = useApiClient();
  const shifts = useQuery({
    queryKey: [name, 'shifts'] as const,
    queryFn: async (context) =>
      (await fetchShiftList(context, client, filter)).items.map((shift) => shift.shiftCode),
  });

  return <output aria-label={name}>{shifts.data?.join(',') ?? 'none'}</output>;
};

describe('fetchDepartmentList · fetchShiftList — 화면마다 따로 묻던 부서와 교대를 조건마다 한 번만 받는다', () => {
  it('부서는 비활성 포함과 유효한 것만을 따로 한 번씩 묻고, 같은 조건끼리는 함께 쓴다', async () => {
    const server = masterServer();
    renderWithProviders(
      <>
        <DepartmentCodes name="users" includeInactive />
        <DepartmentCodes name="equipment" includeInactive />
        <DepartmentCodes name="alarm" includeInactive={false} />
        <DepartmentCodes name="disposition" includeInactive={false} />
      </>,
      { fetch: server.fetch },
    );

    await waitFor(() => {
      expect(screen.getByLabelText('equipment')).toHaveTextContent('DA,DB');
      expect(screen.getByLabelText('disposition')).toHaveTextContent('DA');
    });
    expect(screen.getByLabelText('users')).toHaveTextContent('DA,DB');
    expect(screen.getByLabelText('alarm')).not.toHaveTextContent('DB');
    expect([...server.seen].sort()).toEqual([
      'departments?includeInactive=false&page=1&size=200',
      'departments?includeInactive=true&page=1&size=200',
    ]);
  });

  it('교대는 서버에 보내는 조건이 같은 조회끼리만 함께 쓰고, 조건이 다르면 따로 묻는다', async () => {
    const server = masterServer();
    renderWithProviders(
      <>
        <ShiftCodes name="pop-check" filter={{}} />
        <ShiftCodes name="work-start" filter={{ includeInactive: false }} />
        <ShiftCodes name="progress" filter={{ includeInactive: true }} />
        <ShiftCodes name="management-all" filter={{ includeInactive: true }} />
        <ShiftCodes name="management-plant" filter={{ plantId: 11, includeInactive: true }} />
      </>,
      { fetch: server.fetch },
    );

    await waitFor(() => {
      expect(screen.getByLabelText('work-start')).toHaveTextContent('SA');
      expect(screen.getByLabelText('management-all')).toHaveTextContent('SA,SB');
      expect(screen.getByLabelText('management-plant')).toHaveTextContent('SA');
    });
    expect(screen.getByLabelText('pop-check')).not.toHaveTextContent('SB');
    expect(screen.getByLabelText('progress')).toHaveTextContent('SA,SB');
    expect([...server.seen].sort()).toEqual([
      'shifts?includeInactive=true&page=1&size=200',
      'shifts?page=1&size=200',
      'shifts?plantId=11&includeInactive=true&page=1&size=200',
    ]);
  });
});
