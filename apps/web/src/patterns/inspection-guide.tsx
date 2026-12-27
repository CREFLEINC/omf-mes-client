import { Button, Icon } from '@crefle/web-ui';
import type { InspectionGuideForward } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';
import { useLayoutEffect, useRef, useState } from 'react';

import { useApiClient } from './api-context';
import { runRequest } from './request';

export const guideTextOf = (
  guide: { guideText?: string | null } | null | undefined,
): string | null => {
  const text = guide?.guideText?.trim() ?? '';
  return text === '' ? null : text;
};

export interface GuideBlock {
  scopeCode: InspectionGuideForward['scopeCode'];
  text: string;
}

export const useInspectionGuide = (inspectionRequestId: number | null) => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: ['inspection-guide', 'request', inspectionRequestId] as const,
    enabled: inspectionRequestId !== null,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/quality/inspection-requests/{inspectionRequestId}', {
          params: { path: { inspectionRequestId: inspectionRequestId as number } },
          signal,
        }),
      ).then((detail): GuideBlock[] =>
        (detail.inspectionGuides ?? []).flatMap((guide) => {
          const text = guideTextOf(guide);
          return text === null ? [] : [{ scopeCode: guide.scopeCode, text }];
        }),
      ),
  });
};

export const InspectionGuideNotice = ({
  inspectionRequestId,
}: {
  inspectionRequestId: number | null;
}) => {
  const blocks = useInspectionGuide(inspectionRequestId).data ?? [];
  const bodyRef = useRef<HTMLDivElement>(null);
  const [expandedFor, setExpandedFor] = useState<number | null>(null);
  const expanded = expandedFor !== null && expandedFor === inspectionRequestId;
  const [overflowing, setOverflowing] = useState(false);

  useLayoutEffect(() => {
    const body = bodyRef.current;
    if (body === null || expanded) return;
    const measure = () => setOverflowing(body.scrollHeight > body.clientHeight + 1);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(body);
    return () => observer.disconnect();
  }, [blocks, expanded]);

  if (blocks.length === 0) return null;
  const t = messages.common.inspectionHub;
  return (
    <div className="inspection-guide-note" role="note" aria-label={t.guide}>
      <div className="inspection-guide-head">
        <Icon name="info" size={18} aria-hidden />
        <strong className="inspection-guide-title">{t.guide}</strong>
        {(overflowing || expanded) && (
          <Button
            variant="text"
            size="sm"
            aria-expanded={expanded}
            onClick={() => setExpandedFor(expanded ? null : inspectionRequestId)}
          >
            {expanded ? t.guideCollapse : t.guideExpand}
            <Icon name={expanded ? 'expand_less' : 'expand_more'} size={18} aria-hidden />
          </Button>
        )}
      </div>
      <div
        ref={bodyRef}
        className="inspection-guide-blocks"
        data-expanded={expanded ? 'true' : undefined}
      >
        {blocks.map((block) => (
          <div key={block.scopeCode} className="inspection-guide-block">
            {blocks.length > 1 && (
              <strong className="inspection-guide-scope">
                {block.scopeCode === 'COMMON' ? t.guideCommon : t.guideItem}
              </strong>
            )}
            <span>{block.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
};
