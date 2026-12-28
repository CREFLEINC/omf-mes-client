import type { Session } from '../patterns/session';

import { jsonResponse, type StubFetch, type StubRoute } from './api-harness';

export const SYNTHETIC_SESSION: Session = {
  userId: 8101,
  loginId: 'SYN-LOGIN-01',
  userName: '합성 사용자 가',
  scopes: [{ businessUnitId: 8301, plantId: 8401 }],
  mustChangePassword: false,
};

const CURRENT_SESSION_PATH = '/app/sessions/current';

const isCurrentSession = (request: Request, method: string): boolean =>
  request.method === method && new URL(request.url).pathname.endsWith(CURRENT_SESSION_PATH);

export const signedInRoute = (session: Session = SYNTHETIC_SESSION): StubRoute => ({
  match: (request) => isCurrentSession(request, 'GET'),
  respond: () => jsonResponse(session),
});

export const signedOutRoute = (): StubRoute => ({
  match: (request) => isCurrentSession(request, 'GET'),
  respond: () =>
    jsonResponse({ code: 'UNAUTHENTICATED', message: '로그인이 필요합니다.' }, { status: 401 }),
});

export const sessionUnavailableRoute = (status = 500): StubRoute => ({
  match: (request) => isCurrentSession(request, 'GET'),
  respond: () => jsonResponse({ code: 'SERVER_ERROR', message: '서버 오류' }, { status }),
});

export const signOutRoute = (status = 204): StubRoute => ({
  match: (request) => isCurrentSession(request, 'DELETE'),
  respond: () =>
    status === 204
      ? new Response(null, { status })
      : jsonResponse({ code: 'SERVER_ERROR', message: '서버 오류' }, { status }),
});

export const withSessionStub =
  (route: StubRoute, rest?: StubFetch): StubFetch =>
  async (request: Request): Promise<Response> => {
    if (route.match(request)) return route.respond(request);

    if (rest === undefined) {
      throw new Error(`요청 스텁이 없습니다: ${request.method} ${request.url}`);
    }

    return rest(request);
  };
