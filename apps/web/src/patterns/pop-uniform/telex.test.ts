import { describe, expect, it } from 'vitest';

import { typeTelex } from './telex';

/** 키를 차례로 눌러 얻는 글. */
const typed = (keys: string, start = ''): string =>
  Array.from(keys).reduce((value, key) => typeTelex(value, key), start);

describe('베트남어 Telex 조합', () => {
  it.each([
    ['khoong', 'không'],
    ['dduwowcj', 'được'],
    ['dduowcj', 'được'],
    ['tieengs', 'tiếng'],
    ['vieejt', 'việt'],
    ['nguwowif', 'người'],
    ['nguyeenx', 'nguyễn'],
    ['looix', 'lỗi'],
    ['hongr', 'hỏng'],
    ['vowx', 'vỡ'],
    ['thieeus', 'thiếu'],
    ['mays', 'máy'],
    ['khuoon', 'khuôn'],
    ['traafy', 'trầy'],
    ['xuwowcs', 'xước'],
    ['bij', 'bị'],
    ['hoawcj', 'hoặc'],
    ['bieens', 'biến'],
    ['dangj', 'dạng'],
    ['kichs', 'kích'],
    ['thuwowcs', 'thước'],
    ['ddungs', 'đúng'],
    ['saif', 'sài'],
    ['luwu', 'lưu'],
    ['luuw', 'lưu'],
    ['muaw', 'mưa'],
    ['ruouwj', 'rượu'],
    ['guiwr', 'gửi'],
    ['giuwax', 'giữa'],
  ])('%s → %s', (keys, word) => {
    expect(typed(keys)).toBe(word);
  });

  it('성조 자리 — 모음 하나 · 둘(받침 유무) · 셋 · 첫소리 qu · gi', () => {
    expect(typed('mas')).toBe('má');
    expect(typed('hoas')).toBe('hóa');
    expect(typed('muaf')).toBe('mùa');
    expect(typed('nghiax')).toBe('nghĩa');
    expect(typed('toans')).toBe('toán');
    expect(typed('suyts')).toBe('suýt');
    expect(typed('ngoaif')).toBe('ngoài');
    expect(typed('quas')).toBe('quá');
    expect(typed('quys')).toBe('quý');
    expect(typed('giaf')).toBe('già');
    expect(typed('gif')).toBe('gì');
    expect(typed('quoocs')).toBe('quốc');
  });

  it('글자를 더 치면 성조가 제자리로 옮겨 간다', () => {
    expect(typed('hoas')).toBe('hóa');
    expect(typed('hoasn')).toBe('hoán');
    expect(typed('tiesng')).toBe('tiéng');
    expect(typed('tiesnge')).toBe('tiếng');
  });

  it('같은 키를 한 번 더 누르면 풀리고 그 글자가 들어간다', () => {
    expect(typed('aaa')).toBe('aa');
    expect(typed('ddd')).toBe('dd');
    expect(typed('uww')).toBe('uw');
    expect(typed('ass')).toBe('as');
    expect(typed('xooong')).toBe('xoong');
  });

  it('z 는 성조를 지우고, 지울 성조가 없으면 z 가 들어간다', () => {
    expect(typed('masz')).toBe('ma');
    expect(typed('maz')).toBe('maz');
  });

  it('성조를 다른 것으로 바꾼다', () => {
    expect(typed('masf')).toBe('mà');
  });

  it('모음이 없으면 성조 · w 키가 글자 그대로 들어간다 — 첫소리 s · r · x 를 친다', () => {
    expect(typed('sai')).toBe('sai');
    expect(typed('xe')).toBe('xe');
    expect(typed('truwowcs')).toBe('trước');
    expect(typed('w')).toBe('w');
  });

  it('대문자를 지킨다', () => {
    expect(typed('Vieejt')).toBe('Việt');
    expect(typed('DDAF')).toBe('ĐÀ');
    expect(typed('OOng')).toBe('Ông');
  });

  it('맨 끝 낱말에만 조합한다 — 앞 낱말 · 숫자 · 기호는 그대로', () => {
    expect(typed('looix', 'máy 3 bị ')).toBe('máy 3 bị lỗi');
    expect(typed('s', 'LOT-12 ')).toBe('LOT-12 s');
    expect(typed('a', '한글')).toBe('한글a');
  });

  it('영문 글자가 아닌 키는 뒤에 붙는다', () => {
    expect(typed(' ', 'lỗi')).toBe('lỗi ');
    expect(typed('7', 'máy')).toBe('máy7');
    expect(typed('|', 'a')).toBe('a|');
  });
});
