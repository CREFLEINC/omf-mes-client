import { useEffect, useState } from 'react';

import { labelMediaShell } from '../pop-label-media';
import type { LabelPaperSize } from './sheet';

/**
 * 프린터에 **걸린 라벨지 크기** — 자재 LOT 라벨(100 × 100 · 100 × 50)과 위치 라벨(100 × 50 · 50 × 30)이 이 크기로
 * 판을 고른다(12-04 LOT 라벨 출력 규격). 셸이 인쇄 때 `SIZE` 로 보내는 값과 같은 셈이다(라벨지 설정 → 단말
 * 환경값 → 프린터 드라이버 · `apps/pop/src/main/label-settings.ts`).
 *
 * ⭐ 판을 따로 고르는 설정을 두지 않는 까닭 — 걸린 라벨지와 고른 판이 어긋나면 그 자리가 곧 잘린 라벨이다.
 *    라벨지를 갈아 끼우면 판도 따라간다.
 *
 * 셸 밖(관리웹 · 시험)이거나 묻지 못하면 `null` — 부르는 쪽이 라벨마다 정한 기본 판을 쓴다.
 */
export const readLabelPaper = async (
  shellPrinterName?: string | null,
): Promise<LabelPaperSize | null> => {
  const shell = labelMediaShell();

  if (shell === null) return null;

  try {
    const state = await shell.read(shellPrinterName ?? undefined);

    return { widthMm: state.media.widthMm, heightMm: state.media.heightMm };
  } catch {
    return null;
  }
};

/** 미리보기용 — 걸린 라벨지 크기를 한 번 읽어 둔다. 읽기 전 · 못 읽으면 `null`. */
export const useLabelPaper = (shellPrinterName?: string | null): LabelPaperSize | null => {
  const [paper, setPaper] = useState<LabelPaperSize | null>(null);

  useEffect(() => {
    let alive = true;

    void readLabelPaper(shellPrinterName).then((next) => {
      if (alive) setPaper(next);
    });

    return () => {
      alive = false;
    };
  }, [shellPrinterName]);

  return paper;
};
