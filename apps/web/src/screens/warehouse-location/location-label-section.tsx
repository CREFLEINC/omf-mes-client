import { AlertBanner, Button, Icon, Skeleton, useToast } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { SaveErrorBanner, useMasterWrite } from '../../patterns/master';
import { locationLabelImage } from './location-label-image';
import { LocationLabelIssueDialog } from './location-label-issue-dialog';
import { locationLabelKeys, useLatestLocationLabel } from './queries';

type DocumentIssueCreate = components['schemas']['DocumentIssueCreate'];
type DocumentIssueBatchResponse = components['schemas']['DocumentIssueBatchResponse'];

export interface LocationLabelSectionProps {
  locationId: number;
  /** 그림 설명 · 내려받는 파일 이름 · QR 에 쓴다. */
  locationCode: string;
  /** 라벨 첫 줄에 크게 찍는 별칭. 없으면 위치 코드를 크게 찍는다. */
  aliasName: string | null;
  /** 라벨 끝 줄의 창고 코드. */
  warehouseCode: string;
  reasonOptions: { value: string; label: string }[];
}

const t = messages.warehouseLocation.labelSection;

/**
 * 위치 수정 창 안의 라벨(사용자 지시 2026-10-29) — 목록의 「라벨 이미지 생성」을 걷고 위치를 누르면 여기서 본다.
 * 마지막 회차의 라벨을 POP 위치 라벨과 같은 양식으로 그려 보이고(사용자 결정 2026-12-03), 없으면 발행 · 있으면 사유를
 * 받아 재발행한다. 물리 인쇄는 이 화면의 범위가 아니다.
 */
export const LocationLabelSection = ({
  locationId,
  locationCode,
  aliasName,
  warehouseCode,
  reasonOptions,
}: LocationLabelSectionProps) => {
  const { client } = useApiClient();
  const toast = useToast();
  const latest = useLatestLocationLabel(locationId);
  const [reissueOpen, setReissueOpen] = useState(false);
  const [reasonCode, setReasonCode] = useState('');

  /* 발행은 회차를 올리는 되돌릴 수 없는 쓰기다 — 끊긴 뒤 다시 눌러도 한 번만 발행되게 키를 붙들어 둔다. */
  const issueWrite = useMasterWrite<DocumentIssueCreate, DocumentIssueBatchResponse>({
    request: (body, headers) =>
      client.POST('/app/document-issues', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body,
      }),
    etagPath: null,
    invalidateKeys: [locationLabelKeys.of(locationId)],
    knownFields: ['reissueReasonCode'],
    keyLifetime: 'until-applied',
    onSuccess: () => {
      setReissueOpen(false);
      toast.show({ variant: 'success', description: t.issued });
    },
  });

  const issue = (reissueReasonCode?: string): void => {
    issueWrite.write({
      documentTypeCode: 'LOCATION_LABEL',
      targets: [{ targetTypeCode: 'LOCATION', targetId: locationId }],
      ...(reissueReasonCode === undefined ? {} : { reissueReasonCode }),
    });
  };

  const body = () => {
    if (latest.isPending) {
      return (
        <div role="status" aria-label={t.loading}>
          <Skeleton variant="rect" height={160} />
        </div>
      );
    }

    if (latest.isError) {
      return (
        <AlertBanner
          variant="error"
          title={t.listFailed}
          action={
            <Button variant="outlined" size="sm" onClick={() => void latest.refetch()}>
              {messages.common.retry}
            </Button>
          }
        />
      );
    }

    const label = latest.data;
    if (label === null) {
      return (
        <div className="location-label-actions">
          <Button
            variant="tonal"
            leadingIcon={<Icon name="print" size={18} />}
            loading={issueWrite.isSaving}
            disabled={issueWrite.isSaving}
            onClick={() => issue()}
          >
            {t.issue}
          </Button>
        </div>
      );
    }

    const { src } = locationLabelImage({
      warehouseCode,
      locationCode,
      aliasName,
      issueSeq: label.issueSeq,
    });

    return (
      <>
        <figure className="location-label-image">
          {src === null ? (
            <div className="location-label-failed">
              <p>{t.imageFailed}</p>
            </div>
          ) : (
            <img src={src} alt={t.alt(locationCode, label.issueSeq)} />
          )}
        </figure>
        <div className="location-label-actions">
          {src !== null && (
            <a className="location-label-download" href={src} download={`${locationCode}.png`}>
              <Icon name="download" size={18} />
              {t.download}
            </a>
          )}
          <Button
            variant="outlined"
            leadingIcon={<Icon name="refresh" size={18} />}
            onClick={() => {
              issueWrite.reset();
              setReasonCode('');
              setReissueOpen(true);
            }}
          >
            {t.reissue}
          </Button>
        </div>
      </>
    );
  };

  return (
    <section className="location-section location-label-section" aria-label={t.title}>
      <h3 className="location-section-title">{t.title}</h3>
      {!reissueOpen && <SaveErrorBanner error={issueWrite.error} />}
      {body()}

      {reissueOpen && (
        <LocationLabelIssueDialog
          reasonCode={reasonCode}
          reasonOptions={reasonOptions}
          reasonError={issueWrite.fieldErrors.reissueReasonCode}
          isSaving={issueWrite.isSaving}
          onReasonChange={(value) => {
            setReasonCode(value);
            issueWrite.clearFieldError('reissueReasonCode');
          }}
          onConfirm={() => issue(reasonCode)}
          onClose={() => setReissueOpen(false)}
          banner={<SaveErrorBanner error={issueWrite.error} />}
        />
      )}
    </section>
  );
};
