import { TextArea } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import type { VersionFormValues } from './types';
import type { GuideTextField } from './version-summary';

const t = messages.inspectionStandard;

export interface VersionSettingRowProps {
  title: string;
  /** 제목 아래 한 줄 — 건수. 지시문 줄은 두지 않는다(사용자 지시 · #258). */
  summary?: string;
  /** 오른쪽 끝 단추(항목 추가 · 도면 추가 · 지시문 수정). 고칠 수 없는 버전이면 넘기지 않는다. */
  action?: ReactNode;
  /** 줄 아래 내용(검사 항목 표 · 도면) — 늘 펼쳐 둔다(접고 펴기는 걷었다 · 사용자 지시 #258). */
  children?: ReactNode;
  /**
   * 카드 테두리 없이 — 안에 테두리 상자(표)가 있는 칸이 쓴다. 버전 카드 · 칸 카드 · 표 상자로 선이 세 겹이 되어
   * 읽기 어려웠다(사용자 지시 2026-11-27 · 검사 항목).
   */
  plain?: boolean;
}

/**
 * 「버전별 설정」의 한 칸(사용자 시안 · omf-all-around#258) — 테두리 카드에 제목 · 요약, 오른쪽 끝 단추.
 * 검사 항목 · 도면은 그 아래에 종전 탭 내용을 늘 보인다.
 */
export const VersionSettingRow = ({
  title,
  summary,
  action,
  children,
  plain = false,
}: VersionSettingRowProps) => (
  <div className={`inspection-standard-setting-row${plain ? ' is-plain' : ''}`}>
    <div className="inspection-standard-setting-head">
      <div className="inspection-standard-setting-toggle">
        <span className="inspection-standard-setting-text">
          <span className="inspection-standard-setting-title">{title}</span>
          {summary !== undefined && (
            <span className="inspection-standard-setting-summary">{summary}</span>
          )}
        </span>
      </div>
      {action}
    </div>
    {children !== undefined && <div className="inspection-standard-setting-body">{children}</div>}
  </div>
);

/** 지시문 글자 한도 — 서버 칸 길이(#252). */
export const GUIDE_TEXT_MAX = 3000;

/**
 * 「검사 지시문」 줄(#252 · 줄 모양은 #258) — 한 칸이다(#261). 읽을 때는 글(비었으면 흐린 한 줄), 수정 모드에서는 같은 자리가 입력
 * 칸이 된다(사용자 결정 2026-12-07 시안 B — 종전 「지시문 수정」 창). 저장은 바닥 줄 [임시 저장]이 버전 설정과 함께 한다.
 */
export const VersionGuideRow = ({
  values,
  edit,
  banner,
}: {
  /** 보일 값 — 수정 모드에서 고친 글이면 그 글이다. */
  values: VersionFormValues;
  /** 수정 모드 — 주면 입력 칸. 한도를 넘으면 칸이 알리고 임시 저장이 막힌다. */
  edit?: { onChange: (text: string) => void };
  /** 지시문 저장 실패 알림 */
  banner?: ReactNode;
}) => {
  const field: GuideTextField = 'guideText';
  const text = values[field];
  const isTooLong = text.trim().length > GUIDE_TEXT_MAX;

  return (
    <VersionSettingRow title={t.versionSection.rowGuide}>
      {banner}
      {edit !== undefined ? (
        /* 높이는 쓴 줄만큼 늘어난다(사용자 지시 2026-12-07) — app.css `.inspection-standard-guide-input`. */
        <TextArea
          className="inspection-standard-guide-input"
          aria-label={t.fields[field]}
          value={text}
          rows={4}
          maxLength={GUIDE_TEXT_MAX}
          fullWidth
          onChange={(event) => edit.onChange(event.target.value)}
          error={isTooLong ? t.versionSection.guideTooLong(GUIDE_TEXT_MAX) : undefined}
        />
      ) : text.trim() === '' ? (
        /* 비었으면 흐린 한 줄 — 큰 빈 화면이 자리를 차지했다(사용자 결정 2026-12-07 시안 B). */
        <p className="inspection-standard-setting-empty">{t.versionSection.guideNoneTitle}</p>
      ) : (
        <p className="inspection-standard-guide-text">{text}</p>
      )}
    </VersionSettingRow>
  );
};
