import { AlertBanner, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useState } from 'react';

import { Button } from '../../patterns/button';
import { Card } from '../../patterns/card';
import { readDeviceModel } from '../../patterns/device-model';
import { LocalNetworkNotice } from '../../patterns/local-network';
import { useScreenTitle } from '../../patterns/screen-title';
import type { QrCamera } from '../../patterns/qr-camera';
import { ServerAddressSetting } from '../settings/server-address';
import { useRegistrationFlow } from './registration';
import './screen.css';

const t = messages.deviceRegistration;

const CAMERA_STALL_MS = 10_000;
const server = messages.shellHome.settings.server;

const DeviceInfo = () => {
  const { model, platform } = readDeviceModel(navigator.userAgent);
  const parts = [model, platform].filter((part) => part !== null);

  return (
    <section className="device-registration__info">
      <h2>{t.device.label}</h2>
      <p>{parts.length === 0 ? t.device.unknown : parts.join(' · ')}</p>
    </section>
  );
};

const ServerInfo = () => (
  <ServerAddressSetting
    trigger={(open, current) => (
      <section className="device-registration__info device-registration__server">
        <div>
          <h2>{server.label}</h2>
          <p>{current}</p>
        </div>
        <Button variant="outlined" onClick={open}>
          {server.change}
        </Button>
      </section>
    )}
  />
);

const CameraWindow = ({ scanning }: { scanning: boolean }) => (
  <div className="device-registration__viewfinder" data-open={scanning}>
    {scanning ? null : <p>{t.camera.preparing}</p>}
  </div>
);

export const DeviceRegistrationScreen = ({ camera }: { camera?: QrCamera }) => {
  useScreenTitle(t.title, { compact: true });
  const {
    phase,
    terminal,
    retry,
    finish,
    submitCode,
    startCamera,
    showManualEntry,
    cameraEnabled,
  } = useRegistrationFlow({ camera });
  const [code, setCode] = useState('');
  const [stalled, setStalled] = useState(false);

  const scanning = phase === 'scanning';
  const settled = phase === 'receiving' || phase === 'registered';

  useEffect(() => {
    if (!scanning) {
      return;
    }

    const root = document.documentElement;
    root.classList.add('camera-open');

    return () => {
      root.classList.remove('camera-open');
    };
  }, [scanning]);

  useEffect(() => {
    if (!scanning) {
      return;
    }

    const timer = setTimeout(() => {
      setStalled(true);
    }, CAMERA_STALL_MS);

    return () => {
      clearTimeout(timer);
      setStalled(false);
    };
  }, [scanning]);

  return (
    <div className="device-registration" data-phase={phase}>
      {settled ? null : <h1 className="device-registration__headline">{t.unregistered.title}</h1>}

      <LocalNetworkNotice />

      {phase === 'offline' ? (
        <AlertBanner
          variant="warning"
          title={t.offline.title}
          action={
            <Button variant="outlined" onClick={retry}>
              {t.retry}
            </Button>
          }
        />
      ) : null}

      {phase === 'denied' ? (
        <AlertBanner
          variant="warning"
          title={t.camera.denied}
          action={
            <Button variant="outlined" onClick={retry}>
              {t.retry}
            </Button>
          }
        />
      ) : null}

      {phase === 'unsupported' ? (
        <AlertBanner variant="error" title={t.camera.unsupported} />
      ) : null}

      {scanning && stalled ? (
        <AlertBanner
          variant="info"
          title={t.camera.stalled}
          action={
            <Button variant="outlined" onClick={retry}>
              {t.retry}
            </Button>
          }
        />
      ) : null}

      {phase === 'camera-failed' ? (
        <AlertBanner
          variant="warning"
          title={t.camera.failed}
          action={
            <Button variant="outlined" onClick={retry}>
              {t.retry}
            </Button>
          }
        />
      ) : null}

      {phase === 'rejected' ? <AlertBanner variant="error" title={t.rejected.title} /> : null}

      {phase === 'wrong-type' ? <AlertBanner variant="error" title={t.wrongType.title} /> : null}

      {settled && terminal !== null ? (
        <AlertBanner
          variant="success"
          title={t.registered.title}
          action={
            phase === 'registered' ? <Button onClick={finish}>{t.registered.confirm}</Button> : null
          }
        >
          {terminal.terminalCode === null ? null : (
            <p>
              <strong>{terminal.terminalCode}</strong>
            </p>
          )}
        </AlertBanner>
      ) : null}

      {phase === 'receiving' ? <AlertBanner variant="info" title={t.receiving.title} /> : null}

      {!settled && !cameraEnabled ? (
        <form
          className="device-registration__code-form"
          onSubmit={(event) => {
            event.preventDefault();
            submitCode(code);
          }}
        >
          <TextField
            label={t.code.label}
            type="password"
            autoComplete="off"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            fullWidth
          />
          <Button type="submit" disabled={code.trim() === '' || phase === 'offline'}>
            {t.code.submit}
          </Button>
        </form>
      ) : null}

      {!settled && cameraEnabled ? (
        <Button variant="outlined" onClick={showManualEntry}>
          {t.code.switch}
        </Button>
      ) : null}

      {!settled && !cameraEnabled ? (
        <Button variant="outlined" disabled={phase === 'offline'} onClick={startCamera}>
          {t.camera.start}
        </Button>
      ) : null}

      {cameraEnabled && (phase === 'preparing' || scanning) ? (
        <CameraWindow scanning={scanning} />
      ) : null}

      {terminal === null || terminal.terminalCode === null || settled ? null : (
        <Card bordered aria-label={t.terminal.label}>
          <Card.Body className="card-body">
            <p>{`${t.terminal.label} ${terminal.terminalCode}`}</p>
          </Card.Body>
        </Card>
      )}

      <DeviceInfo />
      <ServerInfo />
    </div>
  );
};
