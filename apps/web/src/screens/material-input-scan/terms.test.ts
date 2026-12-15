import { ko, vi } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

const t = ko.materialInputScan;

const allTexts = (node: unknown): string[] => {
  if (typeof node === 'string') return [node];
  if (typeof node === 'function') {
    const args = Array.from({ length: node.length }, (_, index) => (index === 0 ? '예시' : '1'));

    return [String((node as (...rest: string[]) => unknown)(...args))];
  }
  if (node !== null && typeof node === 'object') return Object.values(node).flatMap(allTexts);

  return [];
};

describe('자재 투입 문구와 화면 용어집', () => {
  it('정한 용어를 쓴다', () => {
    expect(t.pairs.progressLabel).toBe('투입 수량');
    expect(t.pairs.progress('30', '100', 'KG')).toBe('30 / 100 KG');
    expect(t.scanned.overMark('5 KG')).toBe('과투입 5 KG');
    expect(t.scanned.pendingMark).toBe('투입 중');
    expect(t.scanned.completeMark).toBe('투입 완료');
    expect(t.scanned.pendingState).toBe('미전송');
    expect(t.scanned.sentState).toBe('전송 완료');
    expect(t.scanned.keypadSubmit).toBe('투입 등록');
    expect(t.scanned.undo).toBe('취소');
    expect(t.scanned.extraInput).toBe('추가 투입');
    expect(t.scanned.remove).toBe('스캔 취소');
    expect(t.scanned.recordsTitle).toBe('투입 내역');
    expect(t.scanned.summaryWaiting(3)).toBe('투입 대기 3건');
    expect(t.scanned.summaryDone(2)).toBe('투입 완료 2건');
    expect(t.remaining.sending('착색 안료', '1 KG')).toBe(
      '착색 안료 1 KG 투입을 다음 스캔 때 전송합니다',
    );
  });

  it('US2-1 공정 반제품 문구는 승인 시안 2판 그대로다', () => {
    expect(t.wip.chip(10, '가공')).toBe('반제품 · 공정 10 가공');
    expect(t.wip.chip(10, null)).toBe('반제품 · 공정 10');
    expect(t.wip.basis('100', '60', '40 EA')).toBe('실적 100 · 투입 60 · 남은 수량 40 EA');
    expect(t.wip.exceeded('40 EA', '100', '60')).toBe(
      '남은 수량(40 EA)보다 많이 넣었습니다. 실적 100 중 60 은 이미 투입했습니다.',
    );
  });

  it('Q24·US4-5·FR-014 끔 공정 안내는 「자재 투입 스캔」 이름을 쓴다(ko·vi)', () => {
    expect(t.inputScanOff.title).toBe(
      '이 공정은 자재 투입 스캔을 사용하지 않습니다. 출고된 자재로 연결됩니다.',
    );
    expect(t.inputScanOff.wipOnlyTitle).toBe(
      '이 공정은 자재 투입 스캔을 사용하지 않습니다. 앞 공정 반제품만 투입해 주세요.',
    );
    expect(t.inputScanOff.field).toBe('스캔 안 함');
    expect(vi.materialInputScan.inputScanOff.title).toContain('quét nạp vật tư');
    expect(vi.materialInputScan.inputScanOff.wipOnlyTitle).toContain('quét nạp vật tư');
  });

  it('쓰지 않는 말이 없다', () => {
    const banned = [
      '받은 수량',
      '투입한 수량',
      '투입 누계',
      '남은 수량',
      '초과',
      '투입 전',
      '스캔 전',
      '입력 중',
      '보낼 예정',
      '보냄',
      '투입 기록',
      '되돌리기',
      '추가 투입 입력',
      '기록됨',
    ];
    const texts = allTexts(t);
    const { wip, wipPick, ...rest } = t;
    const wipTexts = [...allTexts(wip), ...allTexts(wipPick)];
    for (const word of banned) {
      expect(allTexts(rest).filter((text) => text.includes(word))).toEqual([]);
      if (word !== '남은 수량') expect(wipTexts.filter((text) => text.includes(word))).toEqual([]);
    }
    expect(texts.filter((text) => /(^|\s)-\d/.test(text))).toEqual([]);
  });
});
