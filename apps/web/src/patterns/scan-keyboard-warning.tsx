import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

/**
 * 스캔 값에 영문 자판으로는 나올 수 없는 글자가 들었는가(사용자 지시 2026-11-30) — 한글 · 베트남어 입력 상태에서 스캔하면
 * 스캐너가 친 글자가 「ㅁㅇ0303」 · 「Đ」처럼 바뀌어 들어온다. LOT · 시리얼 번호는 영문 · 숫자 · 기호(ASCII)뿐이라 그 밖의 글자가
 * 하나라도 있으면 입력 상태가 영문이 아닌 것으로 본다. 조합 중인 글자도 칸 값에 실려 오므로 값만 보면 된다.
 */
export const isNonEnglishInput = (value: string): boolean => /[^\x20-\x7E]/.test(value);

/** 경고가 걸린 스캔 칸의 덮개 클래스 — 칸 바탕을 붉게(app.css). */
export const SCAN_FIELD_WARN_CLASS = 'scan-field-warn';

/**
 * 스캔 칸 아래 경고 — 칸 바로 아래에 띄워 놓아 조회 줄 높이를 밀지 않는다. 스캔 칸을 감싼 폼(`form.form-actions`) 안에 둔다.
 * 그 상태로는 찾지 않는다 — 바뀐 글자로 찾으면 「LOT 이 없습니다」가 떠 까닭을 잘못 알린다.
 */
export const ScanKeyboardWarning = ({ id }: { id: string }) => (
  <p id={id} className="scan-keyboard-warning" role="alert">
    <Icon name="warning" size={16} aria-hidden />
    {messages.inspectionDocuments.scan.keyboardWarning}
  </p>
);
