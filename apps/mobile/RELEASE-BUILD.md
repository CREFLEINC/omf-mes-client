# 배포 빌드 참고자료

배포용 APK 를 빌드할 때 참고한다. 디버그 APK 는 개발 기기에서만 동작하므로, 배포에는
서명된 릴리스 APK 를 사용한다.

| 항목      | 값                                                                  |
| --------- | ------------------------------------------------------------------- |
| 산출물    | `apps/mobile/android/app/build/outputs/apk/release/app-release.apk` |
| 패키지    | `com.crefle.omfmes.mobile`                                          |
| 서명 별칭 | `omf-mes-mobile`                                                    |
| 서명 방식 | v2 + v3                                                             |
| 지원 단말 | Android 13+ (`minSdk 33`)                                           |

## 준비물

| 항목              | 위치                                                      | 구분                     |
| ----------------- | --------------------------------------------------------- | ------------------------ |
| 빌드 스크립트     | `apps/mobile/scripts/release-build.sh`                    | 저장소 포함 (macOS 전용) |
| 서명 설정         | `apps/mobile/android/app/build.gradle`                    | 저장소 포함              |
| 키스토어 파일     | `~/.secrets/omf-mes-client-android-release.jks`           | **별도 준비**            |
| 키스토어 비밀번호 | macOS Keychain `omf-mes-client-android-release-storepass` | **별도 준비**            |
| API 주소          | `apps/mobile/.env.local`                                  | **별도 준비**            |

⛔ **서명 키와 비밀번호를 이 저장소에 두지 않는다.** 공개 저장소다. 키가 유출되면 제3자가
동일한 서명으로 앱을 배포할 수 있으며, 한 번 push 되면 회수할 수 없다. `build.gradle` 은
값을 환경변수로만 참조한다.

### 별도 준비물 배치

전달받은 파일과 값을 아래 경로에 배치한다. 세 항목 모두 저장소 외부 경로이거나 커밋 대상이
아닌 경로다.

**① 키스토어 파일**

```bash
mkdir -p ~/.secrets && chmod 700 ~/.secrets
cp <전달받은-경로>/omf-mes-client-android-release.jks ~/.secrets/
chmod 600 ~/.secrets/omf-mes-client-android-release.jks
```

다른 경로에 배치하는 경우 빌드 시 `OMF_RELEASE_KEYSTORE` 로 지정한다.

**② 키스토어 비밀번호 → macOS Keychain**

```bash
security add-generic-password -a "$USER" \
  -s "omf-mes-client-android-release-storepass" -w
```

`-w` 뒤에 값을 지정하지 않으면 입력·재입력 프롬프트가 표시된다. 이 방식으로 실행해야 값이
셸 히스토리와 `ps` 목록에 남지 않는다.

macOS 가 아닌 환경에는 Keychain 이 없다. 빌드 시 `OMF_RELEASE_KEYSTORE_PASSWORD` 로 직접
전달한다.

**③ API 주소**

```bash
cat > apps/mobile/.env.local <<'EOF'
VITE_API_BASE_URL=http://<IP>:<PORT>/api
EOF
```

값의 형식은 아래 「API 주소 설정」을 참고한다. 이 파일은 `.gitignore` 의 `*.local` 규칙에
해당하여 커밋되지 않는다.

**배치 확인**

```bash
ls -l ~/.secrets/omf-mes-client-android-release.jks
security find-generic-password -s "omf-mes-client-android-release-storepass" >/dev/null \
  && echo "비밀번호 등록됨"
cat apps/mobile/.env.local
```

세 항목이 모두 준비되면 빌드할 수 있다. 누락된 항목이 있으면 스크립트가 해당 항목을 명시하고
중단한다.

## 키스토어 생성

최초 1회만 수행한다. 키스토어를 전달받았다면 이 절은 해당하지 않는다.

**비밀번호를 명령 인자로 지정하지 않는다.** `ps` 목록과 셸 히스토리에 남는다.

```bash
PASS="$(openssl rand -base64 32)"
security add-generic-password -a "$USER" -s "omf-mes-client-android-release-storepass" -w "$PASS" -U
mkdir -p ~/.secrets && chmod 700 ~/.secrets
printf '%s\n%s\n\n' "$PASS" "$PASS" | keytool -genkeypair \
  -keystore ~/.secrets/omf-mes-client-android-release.jks -storetype PKCS12 \
  -alias omf-mes-mobile -keyalg RSA -keysize 4096 -validity 10950 \
  -dname "CN=OMF-MES Mobile, OU=Client, O=CREFLE, C=KR"
chmod 600 ~/.secrets/omf-mes-client-android-release.jks
unset PASS
```

Keychain 에 먼저 등록한 뒤 키스토어를 생성한다. 순서가 반대이면 중간에 실패했을 때 열 수 없는
파일만 남는다.

⚠ **키스토어를 분실하면 기존에 설치된 앱을 갱신할 수 없다.** 앱을 삭제하고 다시 설치해야
하며, 이때 기기 등록이 해제된다.

### 키스토어 지문 확인

지문이 아래 값과 일치해야 한다. 일치하지 않으면 다른 키이며, 해당 키로 빌드한 APK 는 기존
설치를 갱신할 수 없다.

```bash
keytool -list -v -keystore omf-mes-client-android-release.jks | grep SHA256

# SHA256: 14:DA:58:2B:3A:65:40:CA:F3:E6:EA:F1:CA:C6:09:60:
#         2B:84:A6:08:BA:7D:8D:52:D2:83:5C:EB:BB:8D:34:5A
```

## 개발 도구

최초 1회만 설치한다. 버전 조합이 맞지 않으면 원인을 파악하기 어려운 빌드 오류가 발생한다.

| 항목                       | 버전       | 정의된 위치                       |
| -------------------------- | ---------- | --------------------------------- |
| Node.js                    | 20.19 이상 | `package.json` · `engines`        |
| pnpm                       | 11.20.0    | `package.json` · `packageManager` |
| JDK                        | 21         | 지정 파일 없음                    |
| Gradle                     | 9.5.0      | wrapper 가 자동 설치              |
| Android Gradle Plugin      | 9.3.2      | `android/build.gradle`            |
| Capacitor                  | 8.5.0      | `apps/mobile/package.json`        |
| `compileSdk` · `targetSdk` | 37         | `android/variables.gradle`        |
| `minSdk`                   | 33         | `android/variables.gradle`        |

```bash
# macOS 기준
brew install openjdk@21
brew install --cask android-commandlinetools

export JAVA_HOME=/opt/homebrew/opt/openjdk@21
export ANDROID_HOME=/opt/homebrew/share/android-commandlinetools
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$PATH"

yes | sdkmanager --sdk_root="$ANDROID_HOME" --licenses
sdkmanager --sdk_root="$ANDROID_HOME" \
  "platform-tools" "platforms;android-37.1" "build-tools;37.0.0"
```

에뮬레이터와 시스템 이미지는 빌드에 필요하지 않다. 실기에서만 확인한다면 설치하지 않아도 된다.

## API 주소 설정

IP 와 포트는 `apps/mobile/.env.local` 한 줄로 지정한다. 이 파일은 `.gitignore` 의 `*.local`
규칙에 해당하여 커밋되지 않는다. 사내 주소를 저장소에 기록하지 않는다.

```bash
# apps/mobile/.env.local
VITE_API_BASE_URL=http://<IP>:<PORT>/api
```

빌드 스크립트와 웹 빌드가 모두 이 값을 참조한다. 명령에 직접 지정하면 그 값이 우선한다.

| 항목          | 위치                                                                    |
| ------------- | ----------------------------------------------------------------------- |
| IP · PORT     | `apps/mobile/.env.local` 의 `VITE_API_BASE_URL` (예시는 `.env.example`) |
| 경로 접두     | 동일 값의 끝부분(`/api`). 서버에 접두가 없으면 생략한다                 |
| 버전          | `android/app/build.gradle` 의 `versionCode` · `versionName`             |
| 키스토어 경로 | 환경변수 `OMF_RELEASE_KEYSTORE` (기본 `~/.secrets/...jks`)              |

이 값은 앱의 **처음 서버 주소**다. 설치 후 주소가 바뀌면 다시 빌드하지 않고 단말의
「설정 › 서버 주소」에서 바꾼다(등록 전 단말은 기기 등록 화면 아래 「주소 바꾸기」). 저장하기 전에
그 주소로 연결해 보고, 저장하면 앱이 다시 시작된다. 값을 지정하지 않으면 스크립트가 중단된다. 기본값 `127.0.0.1` 은 단말 자신을
가리키므로 빌드와 설치는 성공하고 조회만 모두 실패한다.

앱 설치 전에 서버 상태를 먼저 확인한다. 인증 없이 호출할 수 있는 경로는 상태 확인 하나다.

```bash
curl -s http://<IP>:<PORT>/api/health
# {"status":"ok","db":"up","uptime":...}
```

## 빌드

스크립트가 Keychain 에서 비밀번호를 읽어 gradle 에 전달하고 서명 검증까지 수행한다. 값이
저장소에도 셸 히스토리에도 `argv` 에도 남지 않는다.

```bash
apps/mobile/scripts/release-build.sh
```

산출물 이름이 `app-release-unsigned.apk` 이면 서명되지 않은 것이며 단말에 설치할 수 없다.

### macOS 외 운영체제

스크립트는 macOS Keychain(`security` 명령)을 사용한다. 다른 운영체제에서는 아래 순서로 직접
실행한다. `build.gradle` 은 환경변수만 참조하므로 운영체제 제약이 없다.

```bash
# ① 웹 빌드 — 이 시점의 API 주소가 앱의 처음 서버 주소가 된다
VITE_API_BASE_URL=http://<IP>:<PORT>/api pnpm --filter @omf-mes/mobile build

# ② 평문 HTTP 설정 — http 주소인 경우에만 생성된다. https 면 기존 설정을 지운다
node apps/mobile/scripts/release-network-config.mjs \
  "http://<IP>:<PORT>/api" apps/mobile/android/app/src/release

# ③ 네이티브 동기화 — 웹 자산과 플러그인이 이 단계에서 생성된다
cd apps/mobile
CAP_ALLOW_CLEARTEXT_HTTP=1 npx cap sync android   # http 인 경우에만 지정

# ④ 서명 빌드
cd android
OMF_RELEASE_KEYSTORE=/경로/omf-mes-client-android-release.jks \
OMF_RELEASE_KEY_ALIAS=omf-mes-mobile \
OMF_RELEASE_KEYSTORE_PASSWORD='<비밀번호>' \
  ./gradlew assembleRelease
```

⚠ ③을 생략하고 ④만 실행하면 **이전 웹 화면이 포함된 APK** 가 생성된다. 웹 자산과 Capacitor
플러그인은 저장소에 없고 ③에서 생성된다.

| 환경변수                        | 용도              | 기본값                                          |
| ------------------------------- | ----------------- | ----------------------------------------------- |
| `OMF_RELEASE_KEYSTORE`          | 키스토어 경로     | `~/.secrets/omf-mes-client-android-release.jks` |
| `OMF_RELEASE_KEY_ALIAS`         | 키 별칭           | `omf-mes-mobile`                                |
| `OMF_RELEASE_KEYSTORE_PASSWORD` | 키스토어 비밀번호 | 필수                                            |
| `VITE_API_BASE_URL`             | API 주소·포트     | 필수                                            |

## 평문 HTTP

릴리스 빌드는 기본적으로 평문 HTTP 를 차단한다. 설계 결정 20 ① 이 운영 통신을 사내망 전용
평문으로 정했으므로 허용이 필요하다.

⚠ 전에는 빌드 주소의 호스트 하나만 허용했다. 서버 주소를 단말에서 바꿀 수 있게 되면서
**호스트를 가리지 않고 허용한다** — 하나만 열면 단말에서 바꾼 새 IP 가 시스템 정책에 막힌다.
`network_security_config` 는 IP 대역을 적을 수 없어 좁힐 방법이 없다. 앱이 부르는 곳은 빌드
주소나 관리자가 단말에서 넣은 주소뿐이다.

`release-network-config.mjs` 가 `VITE_API_BASE_URL` 의 프로토콜을 확인해 `http` 인 경우에만
아래를 생성한다. `https` 이면 생성하지 않으며 평문은 차단 상태로 유지된다. 이 판정이 릴리스
빌드의 보안 경계이므로 `release-network-config.test.mjs` 가 결과를 고정한다.

```
android/app/src/release/AndroidManifest.xml
android/app/src/release/res/xml/network_security_config.xml   ← 평문 허용
```

⛔ **이 파일들을 커밋하지 않는다.** 사내 호스트가 포함되며 저장소는 공개다.
`android/.gitignore` 의 `app/src/release/` 규칙이 차단하고 있으므로 그 규칙을 삭제하지 않는다.
빌드마다 삭제하고 다시 작성하므로 이전 주소가 남지 않는다.

수동 빌드에서는 아래 명령으로 생성한다. 직접 작성해도 되지만, 이 명령이 주소 검증까지 함께
수행한다.

```bash
node apps/mobile/scripts/release-network-config.mjs \
  "http://<IP>:<PORT>/api" apps/mobile/android/app/src/release
```

생성하지 않으면 빌드는 성공하지만 앱이 서버와 통신하지 못한다. 참고용으로 생성 결과는 다음과
같다.

```xml
<!-- res/xml/network_security_config.xml -->
<network-security-config>
    <base-config cleartextTrafficPermitted="true" />
</network-security-config>
```

```xml
<!-- AndroidManifest.xml -->
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:tools="http://schemas.android.com/tools">
    <application
        android:networkSecurityConfig="@xml/network_security_config"
        tools:replace="android:networkSecurityConfig"
        tools:remove="android:usesCleartextTraffic" />
</manifest>
```

### 허용 계층

| 계층         | 설정                                             | 범위 제한                                                                |
| ------------ | ------------------------------------------------ | ------------------------------------------------------------------------ |
| 시스템 정책  | `network_security_config`                        | 호스트 단위로 좁힐 수 있지만, 단말에서 주소를 바꿀 수 있어 좁히지 않는다 |
| WebView 정책 | `allowMixedContent` (`CAP_ALLOW_CLEARTEXT_HTTP`) | 불가. WebView 전체에 적용된다                                            |

앱이 `https://localhost` 에서 동작하므로 두 계층을 모두 허용해야 통신된다. 시스템 정책만
허용하면 혼합 콘텐츠로 차단되고, WebView 만 허용하면 시스템 정책에서 차단된다.

빌드 후 APK 에 기록된 내용을 확인할 수 있다.

```bash
AAPT2=$ANDROID_HOME/build-tools/37.0.0/aapt2
APK=apps/mobile/android/app/build/outputs/apk/release/app-release.apk

$AAPT2 dump xmltree --file AndroidManifest.xml $APK | grep -i cleartext
# networkSecurityConfig 만 출력되어야 한다
```

Capacitor 는 `usesCleartextTraffic="true"` 를 추가하는데, 이는 주소를 구분하지 않는 전면 허용이다.
`networkSecurityConfig` 가 있으면 무시되지만 매니페스트에 서로 다른 두 정책이 남으므로,
생성된 릴리스 매니페스트가 `tools:remove` 로 제거한다.

⚠ API 서버가 **CORS 응답 헤더를 반환하지 않으면** 평문을 허용해도 화면에서 호출한 요청이
실패한다. 빌드 시 `CAP_NATIVE_HTTP=1` 을 함께 지정해 요청을 네이티브 계층으로 보낸다.

## 서명 확인

```bash
APKSIGNER=$ANDROID_HOME/build-tools/37.0.0/apksigner
APK=apps/mobile/android/app/build/outputs/apk/release/app-release.apk

$APKSIGNER verify --print-certs $APK
# certificate SHA-256 digest: 14da582b3a6540caf3e6eaf1cac60960...
```

스크립트로 빌드한 경우 이 검증이 마지막 단계에 포함되어 있다. 출력된 지문이 「키스토어 지문
확인」의 값과 일치해야 한다.

### 서명 방식

키는 하나다. `v1`~`v4` 는 **동일한 키를 APK 에 기록하는 형식**의 차이이며, 안드로이드 버전마다
읽을 수 있는 형식이 다르다. 네 가지를 `build.gradle` 에 모두 명시한다.

|          | 사용 | 이유                                                         |
| -------- | :--: | ------------------------------------------------------------ |
| v1 (JAR) |  ✗   | `minSdk 33` 미만을 위한 하위 호환이라 대상이 없다            |
| v2       |  ✓   | APK 전체를 서명한다                                          |
| v3       |  ✓   | **키 교체 계보**를 기록한다. 없으면 이후 키를 교체할 수 없다 |
| v4       |  ✗   | `adb --incremental` 전용. 사내 반입 설치와 무관하다          |

⚠ **네 가지를 모두 명시해야 한다.** AGP 는 아무것도 지정하지 않으면 `minSdk` 를 기준으로
자동 결정하는데, 하나라도 명시하면 자동 결정을 중단하고 나머지를 비활성화한다.
`enableV3Signing` 만 지정하면 v2 블록이 누락된다.

⚠ **`apksigner verify -v` 는 APK 에 포함된 형식이 아니라 「해당 `minSdk` 에서 실제로 사용되는
형식」을 출력한다.** Android 9 이상에서는 v3 이 v2 를 대체하므로 `--min-sdk-version 33` 으로
조회하면 v2 가 `false` 로 표시된다. 포함 여부를 보려면 낮은 값으로 조회한다.

```bash
$APKSIGNER verify -v --min-sdk-version 24 $APK   # 포함된 형식 → v2·v3 모두 true
$APKSIGNER verify -v --min-sdk-version 33 $APK   # 실제 사용 형식 → v3 만 true
```

## 단말 설치

설계 결정 20 에서 확정된 내용을 따른다.

|     | 항목      | 확정 내용                                                                                    |
| :-: | --------- | -------------------------------------------------------------------------------------------- |
|  ②  | 배포 경로 | 사내 반입 설치. USB 로 옮겨 수동 설치하며, 단말에서 「알 수 없는 출처 설치」를 허용해야 한다 |
|  ④  | 갱신      | 덮어쓰기 보존형. **갱신 전 미전송 0건을 확인**한다                                           |

덮어쓰기 갱신은 **동일한 키로 서명하고 `versionCode` 를 상향해야** 성립한다. 현재 값은 `4` 이며
배포할 때마다 `android/app/build.gradle` 에서 올린다. 키가 다르면 설치가 거부되고,
`versionCode` 가 같으면 갱신이 아닌 재설치가 된다. 재설치는 앱 저장소를 초기화하므로 미전송
데이터가 남아 있으면 함께 사라진다.

### 새 단말 처음 설치 — 홈 화면 아이콘

새 단말에 처음 설치할 때는 설치 이유를 「사용자」(USER)로 준다. 그러면 Launcher3 의 「홈 화면에 앱 아이콘 추가」
설정(기본 켜짐)에 따라 OMF-MES 아이콘이 홈 화면에 저절로 놓인다. iData T5 (Android 15)에서 확인했다.

- USB 로 설치할 때:

  ```bash
  adb install --install-reason 4 <apk>
  ```

  `--install-reason` 없이 설치하면 아이콘은 앱 서랍에만 있다.

- MDM 으로 설치할 때: MDM 이 어떤 설치 이유를 쓰는지는 MDM 마다 다르다. 처음 한 번은 반드시 시험 패키지로 확인한다.
  MDM 으로 설치한 뒤 홈 화면에 아이콘이 생기는지 본다.
- 이미 설치했는데 홈 화면에 아이콘이 없는 단말: 관리자가 앱 서랍에서 OMF-MES 아이콘을 길게 눌러 홈 화면으로
  한 번 끌어다 놓는다. 앱은 홈 화면에 아이콘을 놓아 달라고 묻지 않는다.
- 무선 갱신은 아이콘을 새로 놓지 않는다. 갱신은 새 설치가 아니기 때문이다.

### 무선 갱신 올리기

최초 설치 이후에는 서버에 새 APK 를 올려 단말이 스스로 받게 한다. USB 설치는 **최초 설치와
비상용**으로만 남긴다.

1. `android/app/build.gradle` 의 `versionCode` 를 올린다. 서버에 올라간 값보다 커야 한다.
2. 서명 APK 를 빌드한다: `apps/mobile/scripts/release-build.sh`
3. 릴리스 정보를 만든다. `ANDROID_HOME` 이 필요하며 필수 갱신이면 `--required` 를 붙인다.

   선택 갱신이면 아래 명령만 실행한다.

   ```bash
   node apps/mobile/scripts/release-manifest.mjs \
     apps/mobile/android/app/build/outputs/apk/release/app-release.apk
   ```

   필수 갱신이면 아래 명령만 실행한다(위 명령과 함께 실행하지 않는다).

   ```bash
   node apps/mobile/scripts/release-manifest.mjs \
     apps/mobile/android/app/build/outputs/apk/release/app-release.apk --required
   ```

   APK 와 같은 폴더에 `release.json` 이 생긴다. 칸은 `versionCode` · `versionName` · `sha256` ·
   `sizeBytes` · `required` 다섯 개이며, 나머지 칸(`minRequiredVersionCode` · `publishedAt` ·
   `fileName`)은 서버 스크립트가 채운다.

4. 서버 저장소에서 `deploy/mobile-release.sh` 로 올린다. 인자와 시험 방법은 서버 저장소
   `deploy/RELEASE.md` 의 「모바일 앱 올리기」를 따른다. 여기에 옮겨 적지 않는다.

⛔ **시험용 APK 는 하노이 운영 서버에 올리지 않는다.** 시험은 서버 문서의 로컬 절차(`--local`)로 한다.

⛔ 서명 키 · 키스토어 비밀번호 · 사내 서버 주소 · 단말 토큰은 `release.json` 에도, 문서에도, 로그에도
남기지 않는다.

무선 갱신 설치가 끝나면 앱이 닫힌다. 작업자가 앱 아이콘을 눌러 다시 연다. 안드로이드가 백그라운드에서 앱이
스스로 다시 열리는 것을 막기 때문이다.

단말에서 첫 무선 갱신을 받을 때 안드로이드가 「이 앱 설치 허용」을 한 번 묻는다. 허용하지 않으면
내려받은 APK 가 설치되지 않는다. 갱신 전 미전송 0건 확인은 그대로 필요하다.

## 현장 단말 설정 (iData MDM Pro)

무선 갱신 때 작업자가 Play 프로텍트 창을 거치지 않도록 단말을 MDM 으로 설정한다. iData T5 (Android 15)에서
확인했다.

### Google Play 프로텍트 확인 창 끄기

전역 설정(Global) `package_verifier_user_consent` 를 `-1` 로 둔다. 이 값이 없으면 갱신할 때마다
Play 프로텍트가 「앱 검사 권장」 창을 띄워 작업자가 「세부정보 더보기 → 검사 없이 설치」를 눌러야 한다.
`-1` 로 둔 뒤 갱신 네 번 모두 창 없이 설치됐다.

- 대가: 그 단말에서 Play 스토어 밖으로 설치하는 **모든 앱**에 대해 Google 의 악성 앱 검사가 꺼진다.
  OMF-MES 만 꺼지는 것이 아니다.
- 그래서 iData MDM Pro 에서 함께 막는다.
  - 회사가 승인한 앱만 설치되게 한다(앱 허용 목록). 다른 앱이 알 수 없는 출처 설치를 하지 못하게 막는다.
  - OMF-MES(`com.crefle.omfmes.mobile`)는 「알 수 없는 앱 설치」(REQUEST_INSTALL_PACKAGES) 허용을 그대로 둔다.
    막으면 무선 갱신이 설치되지 않는다.
- 정책을 적용한 뒤 반드시 확인한다. 시험 릴리스를 운영이 아닌 서버에 올리고, 정책이 걸린 단말 한 대에서 무선
  갱신이 한 번 끝까지 설치되는지 본다. 설치되지 않으면 정책을 고친 뒤 다시 확인한다.
- ⛔ 창이 뜨더라도 「앱 검사」는 누르지 않는다. 우리 APK 가 Google 로 올라간다. 「세부정보 더보기 → 검사 없이 설치」를
  누른다.

### MDM 없이 단말 한 대씩 (USB)

개발 PC 에 USB 로 연결하고 adb 로 설정한다.

```bash
adb shell settings put global package_verifier_user_consent -1
```

이 방법은 Play 프로텍트 검사만 끈다. 위의 설치 제한(회사 앱만)은 MDM 정책으로 따로 걸어야 한다. 걸기 전까지는 그
단말에 다른 앱을 설치하지 않는다. 무선 갱신 확인 단계도 똑같이 한다. 설정이 끝나면 단말을 돌려주기 전에 USB
디버깅을 끈다(설정 → 개발자 옵션 → USB 디버깅).

### 스캐너 출력 방식 (iScan)

iData 스캐너 앱 iScan 의 출력 방식을 「HID & Broadcast」로 둔다. 끝 문자는 Enter 로 둔다. 단말마다 따로 설정하므로 새
단말을 준비할 때와 단말을 초기화한 뒤 꼭 확인한다.

- 「입력 칸에 넣기」 방식으로 두면 스캔이 멈출 수 있다. 스캔 칸이 한 번 포커스를 잃으면 안드로이드 입력 통로가 끊기고,
  앱이 포커스를 되찾아도 다시 이어지지 않는다. 화면에는 커서가 보이지만 스캔 값은 버려진다(#2456).
- HID 는 스캔 값을 키 입력으로 보낸다. 앱은 스캔 칸에 포커스가 없어도 빠르게 들어온 키와 Enter 를 스캔 칸으로 옮겨 받는다.
- Broadcast 신호는 지금 앱이 받지 않는다. 켜 두어도 영향은 없다.
- 확인: 적치 화면에서 LOT 라벨을 스캔해 결과가 뜨는지 본다. 화면의 빈 곳을 한 번 누른 뒤 다시 스캔해도 결과가 떠야 한다.
- 입력 칸 방식으로 둔 단말에서 스캔이 멈췄다면, 알림창을 내렸다 올리거나 홈에 갔다가 앱으로 돌아오면 임시로 풀린다.

## 참고

| 항목      | 현재 상태                                                                                                                   |
| --------- | --------------------------------------------------------------------------------------------------------------------------- |
| 난독화    | `minifyEnabled` 비활성. 설계에 결정이 없다. 활성화하면 Capacitor 플러그인 리플렉션에 영향을 줄 수 있어 별도 확인이 필요하다 |
| 실기 통신 | APK 에 기록된 네트워크 정책까지 확인했다. 실제 사내 서버와의 통신은 확인하지 않았다                                         |
