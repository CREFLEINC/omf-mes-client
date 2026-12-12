
const USAGE = [
  'POP_API_TARGET 에 백엔드 «원점»을 준다 — 경로(/api)는 붙이지 않는다.',
  '',
  '  VITE_API_BASE_URL 없이 화면을 굽고(기본이 pop://app/api 다):',
  '    pnpm --filter @omf-mes/web build:pop',
  '  셸을 굽는다:',
  '    POP_API_TARGET=http://<백엔드-호스트>[:포트] pnpm --filter @omf-mes/pop dist',
].join('\n');

export const resolveApiTarget = (value, isRelease) => {
  const raw = (value ?? '').trim();

  if (raw === '') {
    if (isRelease) throw new Error(`POP_API_TARGET 이 비어 있다.\n\n${USAGE}`);
    return '';
  }

  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`POP_API_TARGET 이 주소가 아니다: ${raw}\n\n${USAGE}`);
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`POP_API_TARGET 은 http·https 여야 한다: ${raw}\n\n${USAGE}`);
  }

  const path = url.pathname.replace(/\/+$/, '');
  if (path !== '' || url.search !== '' || url.hash !== '') {
    throw new Error(
      `POP_API_TARGET 에 경로가 붙어 있다: ${raw}\n` +
        '셸이 화면의 경로(/api/...)를 그대로 이어 붙이므로 이 값에는 원점만 준다.\n' +
        `예: ${url.origin}\n\n${USAGE}`,
    );
  }

  return url.origin;
};
