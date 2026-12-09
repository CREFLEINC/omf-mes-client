import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { useTerminalCode } from '../../app/work-counts';
import { useScreenTitle } from '../../patterns/screen-title';
import { UnregisterDevice } from '../device-registration/unregister';
import { LANGUAGE_LABEL, LanguageSetting } from './language';
import { ServerAddressSetting } from './server-address';
import './screen.css';

const t = messages.shellHome.settings;
const unregister = messages.deviceRegistration.signIn.unregister;

/**
 * 설정. 작업 목록(홈) 앱바의 사번 칩 오른쪽 아이콘으로 들어온다(사용자 지시 2026-11-23, 홈 맨 아래
 * 단추에서 옮김).
 *
 * 드물게 쓰는 것을 모은다 - 서버 주소 · 앱 언어 · 기기 등록 해제다. 사번 입력 화면에 두었을 때는 교대 때마다
 * 눈에 걸렸다. 행은 홈의 업무 행과 같은 모양이다.
 */
export const SettingsScreen = () => {
  useScreenTitle(t.label);
  const terminalCode = useTerminalCode();

  return (
    <div className="settings">
      <section className="settings__group" aria-labelledby="settings-device">
        <h2 id="settings-device" className="settings__heading">
          {t.device}
        </h2>
        {/*
          이 기기가 어떤 단말로 등록됐는지 — 읽기 전용 줄(누르는 행 아님). 등록 뒤에는 여기 말고 볼 곳이 없었다
          (M-CO-01(기기 등록·사번 인증) §5-2, omf-all-around#439).
        */}
        {terminalCode === null ? null : (
          <div className="settings__row settings__row--static">
            <span className="settings__icon">
              <Icon name="smartphone" size={24} />
            </span>
            <strong>{t.terminalCode}</strong>
            <span className="settings__value">{terminalCode}</span>
          </div>
        )}
        {/* 지금 붙은 주소를 행 오른쪽에 보인다 - 열지 않고도 어디에 붙었는지 안다. */}
        <ServerAddressSetting
          trigger={(open, current) => (
            <button type="button" className="settings__row" onClick={open}>
              <span className="settings__icon">
                <Icon name="dns" size={24} />
              </span>
              <strong>{t.server.label}</strong>
              <span className="settings__value">{current}</span>
              <Icon name="chevron_right" size={24} className="settings__chevron" />
            </button>
          )}
        />
        {/* 앱 언어 - 행 이름은 「언어 · Ngôn ngữ」로 어느 언어로 떠 있어도 같다(지금 언어를 못 읽어도 찾을 수 있게). */}
        <LanguageSetting
          trigger={(open, current) => (
            <button type="button" className="settings__row" onClick={open}>
              <span className="settings__icon">
                <Icon name="language" size={24} />
              </span>
              <strong>{LANGUAGE_LABEL}</strong>
              <span className="settings__value">{current}</span>
              <Icon name="chevron_right" size={24} className="settings__chevron" />
            </button>
          )}
        />
        {/* 쓸 수 있는 기기다 - 보내지 못한 기록이 있으면 막고, 없으면 위 줄의 기기 코드를 입력해야 해제된다. */}
        <UnregisterDevice
          guard={{ terminalCode }}
          trigger={(open) => (
            <button type="button" className="settings__row" onClick={open}>
              <span className="settings__icon">
                <Icon name="phonelink_erase" size={24} />
              </span>
              <strong>{unregister.open}</strong>
              <Icon name="chevron_right" size={24} className="settings__chevron" />
            </button>
          )}
        />
      </section>
    </div>
  );
};
