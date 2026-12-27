import { registerLocale } from './index';
import { ko } from './ko';
import { vi } from './vi';

registerLocale('ko', ko);
registerLocale('vi', vi);

export { ko, vi };

export const LOCALES = { ko, vi } as const;
