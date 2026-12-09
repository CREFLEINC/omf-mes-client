/*
 * POP 단말의 언어를 정한다 — **설정에서 고른 언어가 먼저, 없으면 Windows 표시 언어다.**
 *
 * ⛔ **`pop-main.tsx` 에서 화면을 싣는 import 보다 먼저 import 한다.** 화면이 문구 슬라이스를
 * 모듈 최상위에서 붙잡으므로(`const t = messages.xxx`), 싣고 나서 정하면 이미 붙잡은 자리는
 * 한국어로 남는다. ES 모듈은 import 순서대로 평가되므로 이 파일을 위에 두는 것으로 충분하다.
 *
 * 고르는 자리는 설정 › 단말이다(사용자 결정 2026-12-09) — 전에는 Windows 표시 언어만 따라, 단말마다 운영체제
 * 설정을 바꿔야 했다. 고른 값은 이 단말이 기억한다(`patterns/locale-preference` — 관리웹과 같은 장치).
 * 고른 적이 없으면 Electron 의 `navigator.languages`(운영체제 표시 언어)를 따르고, 모르는 언어면 한국어다.
 */
import { activeLocale, setLocale } from '@omf-mes/i18n';

import { startingLocale } from '../patterns/locale-preference';

setLocale(startingLocale());
document.documentElement.lang = activeLocale();
