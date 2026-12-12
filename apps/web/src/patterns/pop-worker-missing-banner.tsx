import { AlertBanner } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

const t = messages.popChrome;

export interface PopWorkerMissingBannerProps {
  workerNo: string | null;
}

export const PopWorkerMissingBanner = ({ workerNo }: PopWorkerMissingBannerProps) =>
  workerNo === null || workerNo.trim() === '' ? (
    <div className="banner-slot">
      <AlertBanner variant="warning">{t.workerMissing}</AlertBanner>
    </div>
  ) : null;
