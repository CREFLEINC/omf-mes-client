import { DatePicker as BaseDatePicker, type DatePickerProps } from '@crefle/web-ui';
import { activeLocale, type Locale } from '@omf-mes/i18n';
import { forwardRef } from 'react';

const CALENDAR_LOCALE: Record<Locale, string> = { ko: 'ko-KR', vi: 'vi-VN' };

/** 달력의 월·요일을 화면 언어로 그린다 — 공용 DatePicker 는 넘기지 않으면 한국어로 그린다(omf-all-around#501). */
export const DatePicker = forwardRef<HTMLButtonElement, DatePickerProps>((props, ref) => (
  <BaseDatePicker ref={ref} locale={CALENDAR_LOCALE[activeLocale()]} {...props} />
));

DatePicker.displayName = 'DatePicker';
