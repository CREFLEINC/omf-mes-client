import { DatePicker as BaseDatePicker, type DatePickerSingleProps } from '@crefle/web-ui';
import { activeLocale, type Locale } from '@omf-mes/i18n';

const CALENDAR_LOCALE: Record<Locale, string> = { ko: 'ko-KR', vi: 'vi-VN' };

export const DatePicker = (props: DatePickerSingleProps) => (
  <BaseDatePicker locale={CALENDAR_LOCALE[activeLocale()]} {...props} />
);
