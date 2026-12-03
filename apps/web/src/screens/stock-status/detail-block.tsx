import { EmptyState, Icon } from '@crefle/web-ui';
import { Fragment, type ReactNode } from 'react';

import { InfoTip } from '../../patterns/info-tip';

/**
 * 상세 칸의 한 구획 — 왼쪽 제목, 오른쪽 위 조작 단추. 단말 관리 상세 카드와 같은 틀이다(omf-all-around#375 · 사용자 지시 2026-12-02).
 */
export const DetailBlock = ({
  title,
  hideTitle = false,
  titleInfo,
  actions,
  divided = false,
  children,
}: {
  title: string;
  /** 탭 이름이 이미 같은 말을 해 제목 줄을 보이지 않는다 — `title`은 구획의 접근 이름으로만 쓴다(omf-all-around#393). */
  hideTitle?: boolean;
  /** 제목 오른쪽 ⓘ — 올리거나 초점을 주면 이 글을 말풍선으로 보인다(사용자 지시 2026-12-03). */
  titleInfo?: string;
  actions?: ReactNode;
  /** 앞 구획과 가는 선으로 가른다(상세 칸의 둘째 구획부터 · 사용자 지시 2026-12-02). */
  divided?: boolean;
  children: ReactNode;
}) => (
  <section
    className={divided ? 'stock-status-detail-block is-divided' : 'stock-status-detail-block'}
    aria-label={title}
  >
    {!hideTitle && (
      <div className="stock-status-detail-head">
        {titleInfo === undefined ? (
          <h3 className="stock-status-detail-title">{title}</h3>
        ) : (
          <span className="info-label">
            <h3 className="stock-status-detail-title">{title}</h3>
            <InfoTip text={titleInfo} />
          </span>
        )}
        {actions}
      </div>
    )}
    {children}
  </section>
);

export interface InfoItem {
  key: string;
  label: string;
  value: ReactNode;
  /** 값이 길어 한 줄을 다 쓴다(짝을 두지 않는다). */
  wide?: boolean;
  /** 이 항목부터 새 줄에 둔다(`pairsPerRow` 를 넓혔을 때 묶음을 가른다). */
  breakBefore?: boolean;
}

/** 항목 | 값 | 항목 | 값 네 칸 표 — 단말 관리 단말 정보 표와 같은 모양. `label` 은 보조기술이 묶음을 가르는 이름이다. */
export const InfoTable = ({
  label,
  items,
  inline = false,
  pairsPerRow = 2,
}: {
  label: string;
  items: InfoItem[];
  /** 항목 | 값 짝을 모두 한 줄에 둔다(넓은 칸 · 짧은 값 전용). */
  inline?: boolean;
  /** 한 줄에 놓는 항목 | 값 짝 수(기본 2). 줄을 다 못 채우면 마지막 값 칸이 남은 폭을 쓴다. */
  pairsPerRow?: number;
}) => {
  if (inline) {
    return (
      <div role="group" aria-label={label}>
        <table className="stock-status-info-table">
          <colgroup>
            {items.map((item) => (
              <Fragment key={item.key}>
                <col className="stock-status-info-label-col" />
                <col />
              </Fragment>
            ))}
          </colgroup>
          <tbody>
            <tr>
              {items.map((item) => (
                <InfoPair key={item.key} item={item} colSpan={1} />
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    );
  }

  const rows: InfoItem[][] = [];
  for (const item of items) {
    const last = rows.at(-1);
    if (
      item.wide === true ||
      item.breakBefore === true ||
      last === undefined ||
      last.length === pairsPerRow ||
      last[0]?.wide === true
    ) {
      rows.push([item]);
    } else {
      last.push(item);
    }
  }

  return (
    <div role="group" aria-label={label}>
      <table className="stock-status-info-table">
        {/*
         * 열 폭을 못 박는다 — 고정 배치는 첫 줄로 폭을 정해, 첫 줄이 한 줄을 다 쓰면(품목코드) 오른쪽 항목 칸이
         * 왼쪽보다 넓어졌다(사용자 지시 2026-12-02). 항목 칸 둘은 같은 폭, 값 칸 둘이 나머지를 반씩.
         */}
        <colgroup>
          {Array.from({ length: pairsPerRow }, (_, index) => (
            <Fragment key={index}>
              <col className="stock-status-info-label-col" />
              <col />
            </Fragment>
          ))}
        </colgroup>
        <tbody>
          {rows.map((row) => (
            <tr key={row.map((item) => item.key).join('-')}>
              {row.map((item, index) => (
                <InfoPair
                  key={item.key}
                  item={item}
                  /* 줄을 다 못 채웠으면 마지막 값 칸이 남은 칸을 모두 쓴다. */
                  colSpan={index === row.length - 1 ? (pairsPerRow - row.length) * 2 + 1 : 1}
                />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

const InfoPair = ({ item, colSpan }: { item: InfoItem; colSpan: number }) => (
  <>
    <th scope="row">{item.label}</th>
    <td colSpan={colSpan > 1 ? colSpan : undefined}>{item.value}</td>
  </>
);

/** 고르기 전 안내 — 옅은 원 바탕 아이콘 + 제목 + 보조 문구(단말 관리와 같다). */
export const PickEmpty = ({ title, description }: { title: string; description: string }) => (
  <EmptyState
    size="sm"
    className="users-roles-pick-empty"
    icon={
      <span className="inspection-standard-empty-icon">
        <Icon name="inventory_2" size={20} />
      </span>
    }
    title={title}
    description={description}
  />
);
