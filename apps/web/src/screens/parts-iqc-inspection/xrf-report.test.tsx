import { act, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { createStubFetch, jsonResponse, renderHookWithProviders } from '../../test/api-harness';
import { useXrfReports } from './xrf-report';
import { useSubmitInspection, type SubmitVariables } from './queries';

describe('XRF staged reports', () => {
  it('selects before saving, uploads after draft creation and retries without creating another draft', async () => {
    const events: string[] = [];
    let uploads = 0;
    let done = false;
    let version = 1;
    const { result } = renderHookWithProviders(
      () => {
        const reports = useXrfReports(null);
        const submit = useSubmitInspection(() => {
          done = true;
        }, reports.resolveAttachments);
        return { reports, submit };
      },
      {
        fetch: createStubFetch([
          {
            match: (r) => new URL(r.url).pathname === '/quality/inspection-results',
            respond: async (r) => {
              events.push('create');
              const body = await r.json();
              expect(body.measurements[0].xrf).not.toHaveProperty('attachmentId');
              return jsonResponse({
                inspectionResultId: 32,
                versionNo: version,
                statusCode: 'DRAFT',
              });
            },
          },
          {
            match: (r) => new URL(r.url).pathname === '/app/attachments' && r.method === 'POST',
            respond: async (r) => {
              events.push('upload');
              uploads++;
              return jsonResponse({ attachmentId: 3001 });
            },
          },
          {
            match: (r) => r.method === 'PUT',
            respond: async (r) => {
              events.push('update');
              const body = await r.json();
              if (body.measurements[0].xrf?.attachmentId === 3001 && version === 1) {
                version++;
                return jsonResponse(
                  { errors: [{ code: 'TEST_FAILURE', message: 'retry' }] },
                  { status: 500 },
                );
              }
              return jsonResponse({
                inspectionResultId: 32,
                versionNo: ++version,
                statusCode: 'DRAFT',
              });
            },
          },
        ]),
      },
    );
    let attachmentId: number | null = null;
    await act(async () => {
      attachmentId = await result.current.reports.upload(
        new File(['report'], 'XRF.pdf', { type: 'application/pdf' }),
      );
    });
    expect(events).toEqual([]);
    expect(result.current.reports.ready).toBe(true);
    expect(result.current.reports.fileNameOf(attachmentId!)).toBe('XRF.pdf');
    const variables: SubmitVariables = {
      inspectionRequestId: 7,
      draftResultId: null,
      previousResultId: null,
      uomId: 1,
      inspectedAt: '2026-12-19T00:00:00Z',
      inspectedQty: 1,
      rejectedQty: 0,
      overallJudgmentCode: '',
      defects: [],
      remarks: '',
      draftOnly: true,
      measurements: [
        {
          inspectionItemSpecId: 1,
          sampleNo: 1,
          judgmentCode: 'ACCEPTED',
          measuredAt: '2026-12-19T00:00:00Z',
          xrf: { attachmentId: attachmentId!, elements: [] },
        },
      ],
    };
    act(() => result.current.submit.write(variables));
    await waitFor(() => expect(result.current.submit.error).not.toBeNull());
    expect(done).toBe(false);
    act(() => result.current.submit.write(variables));
    await waitFor(() => expect(done).toBe(true));
    expect(events.filter((e) => e === 'create')).toHaveLength(1);
    expect(uploads).toBe(1);
    expect(events.slice(0, 3)).toEqual(['create', 'upload', 'update']);
  });
});
