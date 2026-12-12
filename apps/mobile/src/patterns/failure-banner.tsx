import { AlertBanner, type AlertBannerProps } from '@crefle/web-ui';

export interface FailureBannerProps extends Omit<AlertBannerProps, 'title'> {
  title: string | null;
}

export const FailureBanner = ({ title, ...rest }: FailureBannerProps) =>
  title === null ? null : <AlertBanner {...rest} title={title} />;
