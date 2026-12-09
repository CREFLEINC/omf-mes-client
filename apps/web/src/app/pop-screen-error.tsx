import { messages } from '@omf-mes/i18n';
import { useEffect } from 'react';
import { useLocation, useNavigate, useRouteError } from 'react-router';

import { POP_HOME_PATH } from '../patterns/pop-screen-catalog';
import { PuButton, PuEmpty } from '../patterns/pop-uniform';

const t = messages.popChrome.screenError;

/* 원인은 화면에 내지 않는다(작업자가 할 수 있는 일이 아니다) — 개발 도구 기록에만 남긴다. */
const useLogRouteError = (): void => {
  const error = useRouteError();
  useEffect(() => {
    console.error(error);
  }, [error]);
};

/**
 * 화면 하나가 그리다 멈췄을 때 그 자리에 서는 안내.
 *
 * 받아 주는 곳이 없으면 메뉴와 새로고침까지 함께 사라져, 키오스크에서는 정비용 키로 껐다 켜야 했다.
 * 공통 메뉴(`PopChrome`) 안쪽에 두므로 메뉴는 그대로 남고, 다른 탭을 누르면 그 화면으로 넘어간다.
 *
 * [다시 시도]는 같은 주소로 다시 들어간다 — 사번은 그대로 두고 화면만 새로 그린다.
 */
export const PopScreenError = () => {
  useLogRouteError();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();

  return (
    <div className="pop-screen-error">
      <PuEmpty icon="warn" title={t.title} hint={t.hint}>
        <div className="pop-screen-error__actions">
          <PuButton
            variant="primary"
            onClick={() => {
              void navigate(`${pathname}${search}`, { replace: true });
            }}
          >
            {t.retry}
          </PuButton>
          {pathname !== POP_HOME_PATH && (
            <PuButton
              onClick={() => {
                void navigate(POP_HOME_PATH);
              }}
            >
              {t.home}
            </PuButton>
          )}
        </div>
      </PuEmpty>
    </div>
  );
};

/** 공통 메뉴까지 멈췄을 때 — 화면 전체에 안내를 그리고 처음부터 다시 연다. */
export const PopCrash = () => {
  useLogRouteError();

  return (
    <div className="pop-screen-error pop-screen-error--full">
      <PuEmpty icon="warn" title={t.title} hint={t.hint}>
        <div className="pop-screen-error__actions">
          <PuButton
            variant="primary"
            onClick={() => {
              window.location.reload();
            }}
          >
            {t.restart}
          </PuButton>
        </div>
      </PuEmpty>
    </div>
  );
};
