# POP 업데이트 경로

POP 단말이 새 판을 받아 스스로 다시 설치되는 길과, 새 판을 내보내는 절차를 적는다. 설치본을 굽는 방법은
[RELEASE-BUILD.md](./RELEASE-BUILD.md)에 있다.

## 요약

- 새 판은 **서버의 판 폴더**에 올린다. POP은 지금 붙어 있는 서버에 새 판이 있는지 묻는다.
- 서버 판의 `buildId`가 단말의 것과 **다르면** 머리 줄에 「새 버전」 단추가 뜬다. 판 번호의 크고 작음은 보지 않는다.
- 설치는 작업자가 단추를 누르고 [설치]를 골라야만 시작된다. 강제로 설치하지 않는다.
- 셸이 설치 파일을 받아 크기와 sha256을 확인한 뒤, 관리자 권한으로 조용한 설치(`/S --force-run`)를 띄운다.
- 설치 파일이 켜져 있는 POP을 끄고 덮어 설치한 다음 POP을 다시 켠다. 단말 토큰과 미전송 기록(`%APPDATA%`)은 그대로 남는다.
- POP은 수십 초 동안 꺼진다. [설치]를 누르면 POP 화면 전체가 설치 화면으로 바뀌고, POP이 꺼진 동안에는 설치 파일이 띄운 안내창이 바탕화면 가운데 보인다.
- 이 기능이 없는 옛 판 단말은 **처음 한 번은 손으로 설치**해야 한다. 그다음 판부터 단추로 받는다.

## 전체 흐름

```
[개발 PC]  versionName 올림 → dist 로 굽기 → 설치 파일 + release.json
                                   │
                                   ▼  deploy/pop-release.sh (서버 저장소)
[서버]     판 폴더: omf-mes-pop-<buildId>.exe + latest.json
           GET /api/app/pop-releases/latest            판 정보
           GET /api/app/pop-releases/latest/installer  설치 파일
                                   │
                                   ▼  켤 때 · 30분마다 · [업데이트 확인]
[POP 화면] buildId 비교 → 「새 버전」 단추 → 확인 창 [설치] → 전체 화면 설치 화면
                                   │  IPC update:install (화면 언어 locale 포함)
                                   ▼
[POP 셸]   설치 파일 받기(진행률 → update:progress) → 크기 · sha256 확인
           → powershell Start-Process -Verb RunAs '/S','--force-run','--notice-lang=<ko|vi>'
                                   │  UAC [예]
                                   ▼
[설치 파일] 안내창 띄우기 → POP 강제 종료 → 옛 판 정리 → 덮어 설치 → POP 다시 켜기
                                   │
                                   ▼
[안내창]   지난 시간 표시 → 설치 파일이 끝나고 POP 창이 보이면 닫힘
```

## 1. 판 확인

| 항목      | 내용                                                                                              |
| --------- | ------------------------------------------------------------------------------------------------- |
| 묻는 때   | POP을 켤 때, 그 뒤 30분마다, 설정 › [단말] 「프로그램 버전」의 [업데이트 확인]을 누를 때          |
| 묻는 조건 | 단말이 등록돼 있고, 셸에 `buildId`가 구워져 있을 때. `dist`를 거치지 않은 개발 실행은 묻지 않는다 |
| 묻는 곳   | 단말이 **지금 붙어 있는 서버**. 설정 탭에서 서버 주소를 바꿨다면 바뀐 서버에 묻는다               |
| 인증      | 단말 토큰                                                                                         |
| 판정      | 서버 판의 `buildId`가 단말의 `buildId`와 다르면 새 판으로 본다                                    |

서버 답에 따른 화면은 다음과 같다.

| 서버 답             | 머리 줄          | 설정 「프로그램 버전」                              |
| ------------------- | ---------------- | --------------------------------------------------- |
| 200, 다른 `buildId` | 「새 버전」 단추 | 「새 버전이 있습니다. v1.5 (빌드 …)」와 [설치] 단추 |
| 200, 같은 `buildId` | 단추 없음        | 「최신 버전입니다.」                                |
| 404                 | 단추 없음        | 「서버에 올라온 버전이 없습니다.」                  |
| 그 밖의 실패        | 단추 없음        | 「확인하지 못했습니다. 연결을 확인해 주세요.」      |

## 2. 받기와 검사

셸(`src/main/pop-update.ts`)이 `GET /api/app/pop-releases/latest/installer`를 단말 토큰으로 받는다.

1. 응답의 `ETag`(sha256)와 `Content-Length`가 화면이 본 판 정보와 다르면, 그사이 판이 바뀐 것으로 보고 멈춘다(`changed`).
2. 임시 폴더(`%TEMP%\omf-pop-update`)에 받으며 받은 양을 1% 단위로 화면에 알린다. 확인 창에 진행 막대가 보인다.
3. 다 받은 뒤 크기와 sha256을 다시 계산한다. 다르면 파일을 지우고 멈춘다(`corrupt`).

한 번에 하나만 받는다. 받는 중에 다시 누르면 `busy`로 거절한다.

## 3. 설치

셸은 `powershell Start-Process -FilePath <설치 파일> -ArgumentList '/S','--force-run' -Verb RunAs`로 설치 파일을 띄운다.

- 설치본은 `perMachine`이라 관리자 권한이 필요하다. 그냥 띄우면 Windows가 740으로 거절하므로 `RunAs`를 쓴다.
- UAC가 켜진 단말에서는 관리자 계정이어도 확인 창이 한 번 뜬다. [아니요]를 누르면 POP은 그대로 남고 다시 누를 수 있다(`not-started`).

설치 파일(`build/installer.nsh`)은 다음 차례로 움직인다.

1. 켜져 있는 POP을 이름으로 찾아 강제로 끈다. POP은 키오스크 잠금으로 창 닫기를 막으므로 정상 종료를 청하지 않는다.
2. 옛 판의 제거 프로그램을 부른다. 이 프로그램이 실패하면 설치를 멈추지 않는다. 결과를 기록하고, 옛 판의 제거 등록을 걷은 뒤 같은 폴더에 덮어 설치한다.
3. 설치를 마치면 `--force-run`에 따라 POP을 다시 켠다.

- 손으로 설치할 때는 2를 설치 페이지(`popPrepareInstall`)에서 먼저 한다.
- 조용한 설치에서는 페이지가 뜨지 않으므로 `customUnInstallCheck`가 같은 일을 한다. 이것이 없으면 「Failed to uninstall old application files ... : 2」 창이 뜨고 설치가 멈춘다.

## 설치 중 화면

| 때                 | 보이는 것                                                                                                   |
| ------------------ | ----------------------------------------------------------------------------------------------------------- |
| [설치] 전          | 확인 창. 지금 버전 → 새 버전, 「수십 초 동안 꺼졌다가 자동으로 다시 켜집니다」, 받기부터 다시 켜짐까지의 띠 |
| 받는 중 · UAC 대기 | POP 화면 전체를 덮는 설치 화면. 세 단계, 진행 막대, 단말을 끄지 말라는 안내                                 |
| 설치 시작 뒤       | 같은 화면의 셋째 단계. 1분이 지나도 POP이 꺼지지 않으면 관리자에게 알리라는 문구와 [닫기]                   |
| POP이 꺼진 동안    | 설치 파일이 띄운 안내창(`build/update-notice.ps1`). 늘 위에 보이고 지난 시간을 1초씩 센다                   |

- 안내창은 설치 파일(`build/installer.nsh`의 `customInit`)이 조용한 설치에 `--force-run`이 있을 때만 띄운다. 손으로 설치할 때는 뜨지 않는다.
- 안내창은 설치 파일의 자식이라 POP을 강제로 끌 때 함께 꺼지지 않는다. 관리자 확인을 거절하면 설치 파일이 시작되지 않으므로 안내창도 뜨지 않는다.
- 설치 파일이 끝난 뒤 POP 창이 보이면 스스로 닫힌다. 3분이 지나면 관리자에게 알리라는 문구와 [닫기]로 바뀐다.
- 언어는 `--notice-lang`을 따른다. 이 옵션을 넘기지 않는 옛 판 셸에서 올리면 한국어와 베트남어를 함께 보인다.
- `update-notice.ps1`은 UTF-8 BOM으로 저장한다. BOM이 없으면 Windows PowerShell 5.1이 한글과 베트남어를 깨뜨린다.

## 4. 새 판 내보내기

### 서버 쪽 전제

- 서버가 POP 판 API(`/app/pop-releases/latest`, `/latest/installer`)를 갖춘 판이어야 한다.
- api 컨테이너에 판 폴더 볼륨(`/var/lib/omf-mes/pop-releases`)이 붙어 있어야 한다.
- 둘 중 하나라도 없으면 올리기 스크립트가 멈춘다.

### 차례

1. `apps/pop/package.json`의 `versionName`을 올려 main에 머지한다(예: `1.4` → `1.5`).
2. main을 짧은 경로의 워크트리로 꺼내 굽는다. 순서와 함정은 [RELEASE-BUILD.md](./RELEASE-BUILD.md)를 따른다.

   ```bash
   pnpm --filter @omf-mes/web build:pop
   POP_API_TARGET=http://<서버> pnpm --filter @omf-mes/pop dist
   ```

   `apps/pop/release/`에 `OMF-MES-POP-v<versionName>-<YYMMDD>.exe`와 `release.json`이 생긴다.

3. 설치 파일에 의도한 서버 주소와 `buildId`가 들어갔는지 확인한다.

   ```bash
   bsdtar -xf <설치 파일> resources/app.asar
   LC_ALL=C grep -a -o '<서버 주소>' resources/app.asar | wc -l
   LC_ALL=C grep -a -o '<buildId>' resources/app.asar | wc -l
   ```

4. 서버 저장소의 올리기 스크립트로 먼저 검사만 한 뒤 올린다.

   ```bash
   deploy/pop-release.sh <설치 파일.exe> <release.json> '<SSH 대상>' --dry-run
   deploy/pop-release.sh <설치 파일.exe> <release.json> '<SSH 대상>'
   ```

   스크립트가 크기와 sha256을 검사하고, 지금 올라가 있는 것과 같은 `buildId`는 거절한다. 판 폴더에는 지금 판과 그 앞 두 판만 남긴다.

5. 단말 토큰으로 두 요청을 보내 확인한다.

   | 요청                                         | 기대                                               |
   | -------------------------------------------- | -------------------------------------------------- |
   | `GET /api/app/pop-releases/latest`           | 200, 방금 올린 `buildId`와 `versionName`           |
   | `GET /api/app/pop-releases/latest/installer` | 200, `ETag` = sha256, `Content-Length` = sizeBytes |

올린 순간부터 그 서버에 붙은 모든 POP에 단추가 뜬다. 시험용 서버에 올린 판은 시험이 끝나면 지운다.

### 되돌리기

POP은 `buildId`가 다르기만 하면 새 판으로 본다. 그래서 앞 판을 되돌리고 싶으면, 앞 커밋으로 다시 구운 설치 파일을 새 `buildId`로 올리면 된다. 판 폴더에 남은 옛 파일을 latest로 되돌리는 방법은 쓰지 않는다.

## 값과 파일

| 이름           | 뜻                                                                                                                           | 자리                    |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| `versionName`  | 사람이 보는 번호. 머리 줄에 `v1.5`처럼 보인다                                                                                | `apps/pop/package.json` |
| `buildId`      | 판을 가르는 값. `<브랜치>-<커밋 8자>-<YYMMDD>`, 커밋하지 않은 변경이 있으면 `-dirty<HHMM>`. `POP_BUILD_ID`로 직접 줄 수 있다 | 굽기 때 셸에 들어간다   |
| `release.json` | buildId, versionName, sha256, sizeBytes 4칸                                                                                  | `apps/pop/release/`     |
| `latest.json`  | release.json 4칸에 publishedAt, fileName을 더한 6칸                                                                          | 서버 판 폴더            |

## 문제가 생기면

| 증상                                                                           | 볼 곳                                                                                  |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| 「새 버전」 단추가 안 뜸                                                       | 서버 응답(4장 5번), 단말과 서버의 `buildId`가 같은지, 단말이 어느 서버에 붙어 있는지   |
| 「받은 설치 파일이 손상되었습니다」 · 「그사이 서버의 새 버전이 바뀌었습니다」 | 판 폴더의 설치 파일과 latest.json의 sha256 · 크기                                      |
| 「관리자 확인이 취소되어 설치하지 않았습니다」                                 | UAC에서 [아니요]를 누른 것이다. 다시 [설치]를 누른다                                   |
| 안내창이 뜨지 않음 · 닫히지 않음                                               | 설치 파일 인자에 `--force-run`이 있는지, `%TEMP%\omf-pop-update-notice.ps1`이 생겼는지 |
| 받기와 설치 시작 기록                                                          | `%APPDATA%\OMF-MES POP\logs\update.log`                                                |
| 설치가 멈춤 · 오류 창                                                          | `C:\ProgramData\OMF-MES POP\install.log`                                               |

## 코드 자리

| 자리                                                    | 하는 일                                                                              |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `apps/web/src/patterns/pop-update.tsx`                  | 판 확인, 「새 버전」 단추, 설치 확인 창과 전체 화면 설치 화면, 머리 줄 버전 표시     |
| `apps/web/src/screens/pop-settings/version-section.tsx` | 설정 › [단말] 「프로그램 버전」 칸                                                   |
| `apps/pop/src/main/pop-update.ts`                       | 설치 파일 받기 · 검사 · 관리자 권한 실행                                             |
| `apps/pop/src/main/index.ts`                            | `app:build-id` · `app:version-name` · `update:install` IPC, `update:progress` 이벤트 |
| `apps/pop/src/preload/index.ts`                         | 화면에 `pop.app`, `pop.update` 열기                                                  |
| `apps/pop/scripts/release-id.mjs` · `dist.mjs`          | `buildId` · `versionName` 정하기, `release.json` 만들기                              |
| `apps/pop/build/installer.nsh`                          | POP 강제 종료, 옛 판 정리, 조용한 설치에서의 옛 판 제거 결과 처리, 안내창 띄우기     |
| `apps/pop/build/update-notice.ps1`                      | POP이 꺼진 동안 보이는 안내창                                                        |
| `packages/api-client/src/forward-contract.ts`           | `PopRelease` 계약                                                                    |
