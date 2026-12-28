import { Icon, IconButton } from '@crefle/web-ui';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { useApiClient } from './api-context';
import { runRequest } from './request';

export interface InspectionDrawing {
  attachmentId: number;
  blob: Blob;
}

export const useInspectionDrawings = (versionId: number | null) => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: ['inspection-drawings', versionId ?? 0] as const,
    enabled: versionId !== null,
    staleTime: Infinity,
    queryFn: async ({ signal }): Promise<InspectionDrawing[]> => {
      const listed = await runRequest(() =>
        client.GET('/app/attachments', {
          params: {
            query: { targetTypeCode: 'INSPECTION_PLAN_VERSION', targetId: versionId as number },
          },
          signal,
        }),
      );
      const rows = [...listed.items].sort((a, b) => a.attachmentId - b.attachmentId);
      return Promise.all(
        rows.map(async (row) => ({
          attachmentId: row.attachmentId,
          blob: (await runRequest(() =>
            client.GET('/app/attachments/{attachmentId}/content', {
              params: { path: { attachmentId: row.attachmentId } },
              parseAs: 'blob',
              signal,
            }),
          )) as Blob,
        })),
      );
    },
  });
};

export const InspectionDrawingImages = ({
  drawings,
  altOf,
  labels,
  current: controlled,
  onCurrentChange,
  enlarge,
}: {
  drawings: readonly InspectionDrawing[];
  altOf: (index: number) => string;
  labels: { prev: string; next: string };
  current?: number;
  onCurrentChange?: (index: number) => void;
  enlarge?: { label: string; onOpen: () => void };
}) => {
  const [urls, setUrls] = useState<string[]>([]);
  const [own, setOwn] = useState(0);
  const current = controlled ?? own;
  const setCurrent = onCurrentChange ?? setOwn;
  useEffect(() => {
    const made = drawings.map((drawing) => URL.createObjectURL(drawing.blob));
    setUrls(made);
    setOwn(0);
    return () => made.forEach((url) => URL.revokeObjectURL(url));
  }, [drawings]);

  const count = urls.length;
  const shown = Math.min(current, Math.max(count - 1, 0));
  const go = (index: number): void => setCurrent((index + count) % count);
  const url = urls[shown];

  return (
    <div
      className="inspection-drawings"
      role="group"
      aria-roledescription="carousel"
      tabIndex={count > 1 ? 0 : undefined}
      onKeyDown={(event) => {
        if (count < 2) return;
        if (event.key === 'ArrowLeft') go(shown - 1);
        if (event.key === 'ArrowRight') go(shown + 1);
      }}
    >
      <div className="inspection-drawings-stage">
        {count > 1 && (
          <IconButton
            icon="chevron_left"
            aria-label={labels.prev}
            className="inspection-drawings-nav is-prev"
            onClick={() => go(shown - 1)}
          />
        )}
        {url !== undefined &&
          (enlarge === undefined ? (
            <img key={url} src={url} alt={altOf(shown + 1)} />
          ) : (
            <button
              key={url}
              type="button"
              className="inspection-drawings-open"
              aria-label={enlarge.label}
              onClick={enlarge.onOpen}
            >
              <img src={url} alt={altOf(shown + 1)} />
              <span className="inspection-drawings-enlarge" aria-hidden="true">
                <Icon name="open_in_full" size={18} />
              </span>
            </button>
          ))}
        {count > 1 && (
          <IconButton
            icon="chevron_right"
            aria-label={labels.next}
            className="inspection-drawings-nav is-next"
            onClick={() => go(shown + 1)}
          />
        )}
      </div>
      {count > 1 && (
        <div className="inspection-drawings-dots">
          {urls.map((dotUrl, index) => (
            <button
              key={dotUrl}
              type="button"
              aria-label={altOf(index + 1)}
              aria-current={index === shown ? 'true' : undefined}
              onClick={() => setCurrent(index)}
            />
          ))}
        </div>
      )}
    </div>
  );
};
