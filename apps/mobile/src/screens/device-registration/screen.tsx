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

/**
 * 붙은 서버 주소. 등록 전 단말은 설정 화면에 갈 수 없어 여기서 바꾼다 - 서버에 닿지 않으면
 * 등록 코드도 받을 수 없다.
 */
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

/**
 * 미리보기는 웹 화면 뒤에 그려진다. 이 자리를 비워 두지 않으면 카메라가 켜져 있어도
 * 아무것도 보이지 않아, 작업자는 기기가 멈춘 것으로 읽는다.
 */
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

  const scanning = phase === 'scanning';
  /** 받는 중 · 등록 완료 — 코드 입력 · 카메라 단추를 걷는다. */
  const settled = phase === 'receiving' || phase === 'registered';

  // 셸이 칠하는 바탕을 걷어야 그 뒤의 미리보기가 보인다. 화면을 떠나면 되돌린다.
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

      {phase === 'rejected' ? <AlertBanner variant="error" title={t.rejected.title} /> : null}

      {phase === 'wrong-type' ? <AlertBanner variant="error" title={t.wrongType.title} /> : null}

      {/*
        등록이 끝나면 「등록되었습니다 · 단말 코드」를 남기고 [확인]을 기다린다(M-CO-01 §5-2, omf-all-around#437).
        바로 넘기면 셸 관문이 이 화면을 걷어 내 한 순간도 보이지 않았다.
      */}
      {settled && terminal !== null ? (
        <AlertBanner
          variant="success"
          title={t.registered.title}
          action={
            phase === 'registered' ? <Button onClick={finish}>{t.registered.confirm}</Button> : null
          }
        >
          {/*
            관리자에게 들은 코드와 눈으로 맞춰 보는 값이다. 문장에 묻히지 않게 둔다.
            코드가 안 실려 오면 대조할 것이 없으므로 빈 칸을 숨긴다. 맞춰 보라는 안내 문장은 두지
            않는다(사용자 지시 2026-12-04).
          */}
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

      {/* 받는 중에는 위 등록 표시가 같은 코드를 보인다. 두 번 보이면 어느 쪽을 볼지 갈린다. */}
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
