import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { useTerminalCode } from '../../patterns/this-terminal';
import { useScreenTitle } from '../../patterns/screen-title';
import { UnregisterDevice } from '../device-registration/unregister';
import { LANGUAGE_LABEL, LanguageSetting } from './language';
import { ServerAddressSetting } from './server-address';
import './screen.css';

const t = messages.shellHome.settings;
const unregister = messages.deviceRegistration.signIn.unregister;

export const SettingsScreen = () => {
  useScreenTitle(t.label);
  const terminalCode = useTerminalCode();

  return (
    <div className="settings">
      <section className="settings__group" aria-labelledby="settings-device">
        <h2 id="settings-device" className="settings__heading">
          {t.device}
        </h2>
        {terminalCode === null ? null : (
          <div className="settings__row settings__row--static">
            <span className="settings__icon">
              <Icon name="smartphone" size={24} />
            </span>
            <strong>{t.terminalCode}</strong>
            <span className="settings__value">{terminalCode}</span>
          </div>
        )}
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
