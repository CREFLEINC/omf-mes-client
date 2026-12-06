import { renderTsplPreview, tsplPaperMm } from '../../patterns/label/tspl-preview';
import {
  buildLocationLabelBytes,
  type LocationLabelFields,
} from '../pop-location-label/label-tspl';

export interface LocationLabelImage {
  /** 그림 주소(`data:`). 그리지 못했으면(Canvas 없음) `null`. */
  src: string | null;
  /** 라벨지 크기 — 브라우저 인쇄의 종이 크기로 쓴다. */
  paper: { widthMm: number; heightMm: number } | null;
}

/**
 * 위치 라벨 한 장의 그림 — **POP 위치 라벨(P-06-01)이 프린터로 보낼 명령을 그대로 그림으로 푼다**
 * (사용자 결정 2026-12-03 — 위치 라벨은 POP 양식 하나). 서버 그림(100 × 60)은 더 쓰지 않는다.
 */
export const locationLabelImage = (fields: LocationLabelFields): LocationLabelImage => {
  /* 관리웹은 라벨 프린터의 라벨지를 모른다 — 기본 판(50 × 30). 칸에 안 들면 그리지 않는다(POP 인쇄도 막힌다). */
  let bytes: Uint8Array;

  try {
    bytes = buildLocationLabelBytes(fields);
  } catch {
    return { src: null, paper: null };
  }

  return { src: renderTsplPreview(bytes), paper: tsplPaperMm(bytes) };
};
