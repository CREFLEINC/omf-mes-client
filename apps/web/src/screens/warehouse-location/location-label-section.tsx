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
  locationCode: string;
  aliasName: string | null;
  warehouseCode: string;
  reasonOptions: { value: string; label: string }[];
}

const t = messages.warehouseLocation.labelSection;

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
