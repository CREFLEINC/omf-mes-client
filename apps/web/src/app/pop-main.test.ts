import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { popRoutes } from '../routes/pop';

const source = readFileSync(resolve(process.cwd(), 'src/app/pop-main.tsx'), 'utf8');
const chrome = readFileSync(resolve(process.cwd(), 'src/app/pop-chrome.tsx'), 'utf8');
const html = readFileSync(resolve(process.cwd(), 'pop.html'), 'utf8');

const entryPath = /const POP_ENTRY_PATH = '([^']+)'/.exec(chrome)?.[1];

describe('POP 진입점 배선', () => {
  it('POP 라우트 표를 싣는다 — 관리웹 라우트 표를 싣지 않는다', () => {
    expect(source).toMatch(/\.\.\.popRoutes/);
    expect(source).not.toMatch(/appRouter/);
  });

  it('언어를 정하는 import 가 화면을 싣는 import 보다 먼저다', () => {
    const localeAt = source.indexOf("import './pop-locale';");

    expect(localeAt).toBeGreaterThan(-1);
    expect(localeAt).toBeLessThan(source.indexOf("from '../routes/pop'"));
    expect(localeAt).toBeLessThan(source.indexOf("from '../patterns/"));
    expect(localeAt).toBeLessThan(source.indexOf("from '../screens/"));
  });

  it('#2673 화면 멈춤 · 네트워크 변화 감시를 POP 진입점에서 켠다', () => {
    expect(source).toMatch(/from '\.\.\/patterns\/pop-request-diag'/);
    expect(source).toMatch(/^startPopDiagWatch\(\);$/m);
  });

  it('진입 화면 주소가 POP 라우트 표에 실제로 있다', () => {
    expect(entryPath).toBeDefined();
    expect(popRoutes.map(({ path }) => path)).toContain(entryPath);
  });

  it('루트와 알 수 없는 주소를 진입 화면으로 보낸다', () => {
    expect(source).toMatch(/path: '\/'[\s\S]{0,80}POP_ENTRY_PATH/);
    expect(source).toMatch(/path: '\*'[\s\S]{0,80}POP_ENTRY_PATH/);
  });

  it('배포 셸에 업무용 화면 이동을 싣는다', () => {
    expect(source).toMatch(/element: <PopChrome \/>/u);
    expect(chrome).toMatch(/<PopScreenNav\s/u);
  });

  it('진입 문서가 이 파일을 가리킨다', () => {
    expect(html).toMatch(/src="\/src\/app\/pop-main\.tsx"/);
  });

  it('PC 의 다크 모드 설정을 따르지 않고 항상 밝은 화면으로 연다', () => {
    expect(source).toMatch(/<AppProviders defaultTheme="light">/u);
  });

  it('단말 토큰을 읽은 뒤에 화면을 세운다', () => {
    expect(source).toMatch(/readTerminalToken\(\)\s*\.then\(\s*mount\s*\)/u);
  });

  it('보관 토큰의 확인은 사람이 넣은 값과 다른 갈래로 부른다', () => {
    expect(source).toMatch(/verify\(stored, 'stored'\)/u);
  });

  it('보관 토큰을 한 번만 스스로 확인한다 — 실패해도 되풀이하지 않는다', () => {
    expect(source).toMatch(/const attempted = useRef<string \| null>\(null\)/u);
    expect(source).toMatch(/attempted\.current === stored/u);
    expect(source).toMatch(/attempted\.current = stored/u);
  });
});
