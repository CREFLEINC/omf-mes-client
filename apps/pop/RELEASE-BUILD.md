# POP 설치본 굽기

Windows 단말에 올릴 설치본(`.exe`)을 만드는 절차다. 개발 중 화면 확인은 설치본이 아니라
`pnpm --filter @omf-mes/web dev:pop` 으로 한다.

## 백엔드를 어떻게 부르는가 — 셸이 대신 부른다

설치본의 화면 주소는 `pop://app` 이다. 백엔드는 언제나 **다른 출처**이고, 백엔드가 교차 출처
허용 헤더를 주지 않으면 서버가 멀쩡히 답해도 화면은 응답을 읽지 못한다(실측: `curl` 은 401 을
받는데 같은 요청이 화면에서는 `Failed to fetch`).

그래서 **화면은 자기 주소(`pop://app/api/...`)만 부르고, 셸이 그 요청을 백엔드로 대신 보낸다**
(`src/main/api-relay.ts`). 안드로이드 앱이 `CAP_NATIVE_HTTP` 로 푼 것과 같은 자리다.

- 화면 쪽 기준 URL 은 POP 번들 빌드의 **기본값이 `pop://app/api`** 다(`apps/web/vite.pop.config.ts`)
- 셸 쪽 목적지는 **`POP_API_TARGET` 으로 굽는 사람이 준다** — 저장소에 주소를 적지 않는다

## 굽는 순서

```bash
# 1) 화면 번들 — 환경변수를 주지 않는다(기본값이 중계다)
pnpm --filter @omf-mes/web build:pop

# 2) 셸 + 설치본 — 백엔드 «원점»을 준다
POP_API_TARGET=http://<백엔드-호스트>[:포트] pnpm --filter @omf-mes/pop dist
```

산출물은 `apps/pop/release/` 에 떨어진다.

### 설치 파일 이름

설치 파일 이름은 `OMF-MES-POP-v<버전>-<YYMMDD>.exe` 다(예: `OMF-MES-POP-v1.0-261215.exe`).

- 버전은 `apps/pop/package.json` 의 `versionName`(PDA 의 `versionName` 과 같은 꼴, 예: `1.0`), 날짜는 굽는 PC 의
  오늘 날짜다. 시각은 넣지 않는다.
- 화면 머리 줄과 설정 › [단말] 「프로그램 버전」에는 「버전 1.0」으로 보인다. 판을 바꿔 내보낼 때는 `versionName` 을
  올린다. 올리지 않아도 새 판 판정(`buildId`)에는 지장이 없지만 작업자 눈에는 같은 버전으로 보인다.
- `package.json` 의 `version`(`0.1.0`)은 electron-builder 가 세 자리 꼴을 요구해 남겨 둔 값이다. 화면에 쓰지 않는다.
- `dist` 가 `POP_BUILD_DATE` 를 채워 `electron-builder` 의 `nsis.artifactName` 으로 넘긴다. 다른 날짜로
  찍어야 하면 `POP_BUILD_DATE=261208 pnpm --filter @omf-mes/pop dist` 처럼 준다.
- 같은 날 다시 구우면 같은 이름으로 덮어쓴다 — 서버·모드가 다른 설치본은 다른 폴더에 둔다.

## 새 판 올리기 (자동 업데이트)

POP 은 켤 때와 30분마다 서버의 `GET /api/app/pop-releases/latest` 를 확인한다. 서버 판의 `buildId` 가
자기 것과 **다르면** 머리 줄에 「새 버전」 단추가 뜬다. 작업자가 단추를 누르고 [설치]를 고르면 셸이
설치 파일을 받아 sha256 을 확인한 뒤 관리자 권한으로 `/S --force-run` 조용한 설치를 시작한다.

- `dist` 는 `buildId`(`<브랜치>-<커밋 8자>-<YYMMDD>`)를 한 번 정해 셸에 굽고, 설치 파일 옆에
  `release/release.json` 을 만든다. 두 값이 같아야 설치 뒤 단추가 사라진다.
- 커밋하지 않은 변경이 있으면 `-dirty<HHMM>` 이 붙는다. 서버는 같은 `buildId` 를 두 번 받지 않는다.
- 값을 직접 정하려면 `POP_BUILD_ID=<값>` 을 준다(영문·숫자·`. _ -` 64자 안).
- `dist` 를 거치지 않은 개발 실행은 `buildId` 가 비어 판을 확인하지 않는다.

```bash
POP_API_TARGET=http://<백엔드-호스트> pnpm --filter @omf-mes/pop dist
# 서버 저장소에서
deploy/pop-release.sh --dry-run <설치파일.exe> <release.json> <SSH 대상>
deploy/pop-release.sh <설치파일.exe> <release.json> <SSH 대상>
```

⚠ UAC 가 켜진 단말은 관리자 계정이어도 확인 창이 한 번 뜬다. [아니요]를 누르면 POP 은 그대로
남고 다시 누를 수 있다. 결과는 `%APPDATA%\OMF-MES POP\logs\update.log` 에 남는다.

## 함정 셋

| 함정                                | 결과                                | 바로잡기                           |
| ----------------------------------- | ----------------------------------- | ---------------------------------- |
| `POP_API_TARGET` 에 `/api` 를 붙임  | 요청이 `/api/api/...` 로 나간다     | 원점만 준다. 빌드가 거절한다       |
| 화면 번들에 실서버 절대 주소를 박음 | 중계를 건너뛰어 다시 CORS 에 막힌다 | `VITE_API_BASE_URL` 을 주지 않는다 |
| `POP_API_TARGET` 없이 릴리스        | 켜지지만 아무것도 못 부르는 설치본  | 빌드가 멈춘다                      |

## 빌드 경로는 얕게

`makensis` 는 경로가 깊으면 **말없이 죽는다**(실측). 저장소가 깊은 곳에 있으면 `~/omfpb` 처럼
짧은 경로에 워크트리를 두고 굽는다.

## 목 서버를 가리키는 설치본

화면 동작만 보려면 목을 가리키게 구울 수 있다. **이때는 중계를 쓰지 않는다** — 목의 경로에는
`/api` 접두가 없어 중계가 넘길 대상이 아니고, 목은 교차 출처를 열어 두므로 화면이 절대 주소를
그대로 불러도 된다.

```bash
VITE_API_BASE_URL=http://127.0.0.1:4010 pnpm --filter @omf-mes/web build:pop
POP_API_TARGET=http://127.0.0.1:4010 pnpm --filter @omf-mes/pop dist
```

⚠ 두 번째 줄의 `POP_API_TARGET` 은 이 경우 **쓰이지 않는다.** 릴리스 빌드가 값을 요구하므로
같은 주소를 넣어 둘 뿐이다 — 실서버용으로 잘못 구워 나가는 것보다 낫다.

## 한 PC 에서 POP 두 대로 검증하기

설치는 한 번만 한다. 바탕화면 바로 가기를 복사해 **속성 › 대상** 끝에 옵션을 붙인다.

| 바로 가기 | 대상 끝에 붙일 것 | 저장 자리 |
| --- | --- | --- |
| 첫째 | ` --window` | `%APPDATA%\OMF-MES POP` (원래 자리, 원래 토큰) |
| 둘째 | ` --window --profile=2` | `%APPDATA%\OMF-MES POP (2)` (새 단말, 기기 등록부터) |

- `--profile=<이름>` 은 토큰 · 전송 대기 DB · 서버 주소 · 라벨지 설정을 따로 둔다. 이름은 영문 · 숫자 · `-` · `_` 20자 안.
- `--window` 는 키오스크로 잠그지 않는다. 키오스크 둘은 서로 맨 앞 자리를 다퉈 나란히 쓸 수 없다.
- 둘째 POP 의 서버 주소는 설치 파일에 구운 값으로 시작한다. 첫째에서 설정 탭으로 바꿨다면 둘째도 맞춘다.
- ⛔ 현장 단말 바로 가기에는 붙이지 않는다. 로그인 자동 실행은 옵션 없는 키오스크로 그대로 뜬다.
