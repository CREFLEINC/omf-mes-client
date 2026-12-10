import { Navigate, type RouteObject } from 'react-router';

import { DowntimeRegisterScreen } from '../screens/downtime-register/screen';
import { GoodsIssueQrScreen } from '../screens/goods-issue-qr/screen';
import { MaterialInputScanScreen } from '../screens/material-input-scan/screen';
import { PopLocationLabelScreen } from '../screens/pop-location-label/screen';
import { PopDirectLotLabelScreen } from '../screens/pop-direct-lot-label/screen';
import { PopInspectionHistoryScreen } from '../screens/pop-inspection-history/screen';
import { PopLabelHistoryScreen } from '../screens/pop-label-history/screen';
import { PopShipmentHistoryScreen } from '../screens/pop-shipment-history/screen';
import { PopStockInquiryScreen } from '../screens/pop-stock-inquiry/screen';
import { PopToolLabelScreen } from '../screens/pop-tool-label/screen';
import { PopWorkHistoryScreen } from '../screens/pop-work-history/screen';
import { PopMaterialLotLabelScreen } from '../screens/pop-material-lot-label/screen';
import { PopFieldReturnScreen } from '../screens/pop-field-return/screen';
import { PopMaterialReturnScreen } from '../screens/pop-material-return/screen';
import { PopMaterialDefectScreen } from '../screens/pop-material-defect/screen';
import { PopOqcInspectionScreen } from '../screens/pop-oqc-inspection/screen';
import { PopShipmentCompleteScreen } from '../screens/pop-shipment-complete/screen';
import { ProductLotSplitScreen } from '../screens/product-lot-split/screen';
import { ProductionFlowScreen } from '../screens/production-result/screen';
import { ReworkResultRegisterScreen } from '../screens/rework-result-register/screen';
import { RunningChangeScreen } from '../screens/running-change/screen';
import { PopHomeScreen } from '../screens/pop-home/screen';
import { PopSettingsScreen } from '../screens/pop-settings/screen';
import { ToolUsageScreen } from '../screens/tool-usage/screen';
import { WorkHoldRegisterScreen } from '../screens/work-hold-register/screen';
import { WorkStartScreen } from '../screens/work-start/screen';

/**
 * 합쳐서 없어진 POP 화면의 옛 주소 → 새 자리. 라우트 표에는 서지만 화면이 아니라서 화면 목록(이름표)과
 * 대조할 때 뺀다(`pop-screen-catalog.test.ts`).
 */
export const POP_LEGACY_REDIRECTS: Readonly<Record<string, string>> = {
  '/pop/emergency-work-orders': '/pop/work-start?type=emergency',
  /* 사번 입력 화면(P-CO-01)은 홈으로 합쳤다(omf-all-around#334) — 사번은 홈에서 확인한다. */
  '/pop/worker-assignment': '/pop/home',
};

/**
 * POP(현장 단말) 화면의 라우트 표.
 *
 * **왜 관리웹 라우트와 한 배열에 두지 않는가.** POP은 관리웹의 한 구역이 아니라 **다른
 * 프로그램**이다 — Electron 설치형 셸이 산업용 패널 PC에서 키오스크로 뜬다. 코드가 한 벌인
 * 것은 「도메인 타입·검증·API 클라이언트·디자인 토큰을 공유한다」는 뜻이지 「같은 화면 목록에
 * 산다」는 뜻이 아니다. 한 배열에 섞여 있으면 POP 화면이 늘어날수록 관리웹 라우트 표가 자기
 * 것이 아닌 것으로 채워지고, 두 프로그램의 화면을 **같은 파일에서 동시에 고치게 된다**.
 *
 * `index.tsx`가 로그인(W-CO-01) 주석에서 「별도 라우터는 라우트 표가 둘이 되어 이 주소가
 * 어디 있는지를 두 곳에서 찾게 만든다」며 버린 대안과 형태는 같고 근거는 다르다. 그쪽은
 * **같은 프로그램 안의 한 화면**이라 표를 쪼갤 이유가 없었다. 이쪽은 폼팩터가 갈리므로
 * 「어디서 찾는가」의 답이 오히려 분명해진다 — `/pop`으로 시작하면 여기다.
 *
 * ⛔ **POP 라우트를 `index.tsx`에 직접 추가하지 않는다.** 새 P- 화면은 이 배열에만 붙인다.
 *
 * ⚠ **`index.tsx`는 이 배열을 펼쳐 넣지 않는다**(#752). 소유뿐 아니라 번들도 갈렸다 —
 * 이 표를 세우는 것은 POP 진입점(`app/pop-main.tsx`)뿐이고, `apps/pop`은 POP 전용 산출물
 * (`apps/web/dist-pop`)을 싣는다.
 *
 * 개발 중 브라우저로 이 화면들을 여는 길은 POP 전용 개발 서버다 —
 * `pnpm --filter @omf-mes/web dev:pop` → `http://localhost:5174/pop/...`.
 */
export const popRoutes: RouteObject[] = [
  /*
   * 홈(#291) — **POP 셸의 진입 화면이다**(#334). 사번이 없으면 사번 입력을 세우고, 확인 뒤 남은 작업과 바로가기를 보인다. 권한 코드가 없는
   * 안내 화면이라 이동 후보(`patterns/pop-screen-catalog` 의 `POP_SCREENS`)에는 담지 않는다.
   */
  { path: '/pop/home', element: <PopHomeScreen /> },
  /*
   * 설정(사용자 지시 2026-12-04) — 프린터 · 단말 · 서버 연결. 사번 없이 열리는 단말 설정이라 이동 후보
   * (`POP_SCREENS`)에 담지 않고 묶음 줄 [설정]으로만 간다.
   */
  { path: '/pop/settings', element: <PopSettingsScreen /> },
  /*
   * P-02-03 — **POP(현장 단말) 화면의 첫 라우트다.** 로그인과 같이 관리웹 셸 배열의 형제로
   * 서서 `AppLayout`을 지나지 않는다.
   *
   * 근거: 이 화면 앞에 선 사람은 장갑을 낀 채 스캐너를 든다. 사이드바·상단 바는 마우스로
   * 메뉴를 오가는 사람을 위한 것이라, 1024×768 단말에서는 **누르지 않을 것들이 화면 너비의
   * 4분의 1을 가져간다.** 셸 밖에 선 근거가 로그인과 다르다 — 그쪽은 메뉴가 성립하지 않는
   * 것이고 이쪽은 메뉴를 쓸 손이 없는 것이다.
   *
   * ⛔ **사이드바에 올리지 않는다.** 관리웹 사용자가 갈 자리가 아니다. `P-02-01`(작업 시작)이
   * 작업 시작·재개를 마치면 작업지시를 실은 이 주소(`?workOrderId=`)로 넘긴다.
   *
   * ⚠ **이 라우트도 접근을 제한하지 않는다.** 화면의 단말 게이팅은 오조작을 줄이는 장치이지
   * 집행이 아니다(공유계약 F-1 · F-5) — 집행은 서버의 403이다.
   *
   * ⚠ **단말·공정·사번은 셸이 채운다**(`patterns/pop-identity`). 그 자리가 아직 비어 있어
   * 이 화면은 「단말이 확인되지 않았습니다」로 막힌 채 뜬다 — 모르는 것을 통과로 처리하지
   * 않는다(F-6). `P-CO-01`과 단말 토큰이 서면 그때 채워진다.
   */
  { path: '/pop/material-input', element: <MaterialInputScanScreen /> },
  /*
   * P-05-01 — **POP 태스크 화면이라 셸 밖에 선다**(관리웹 사이드바로 옮겨 다니는 화면이 아니다).
   * 주소 앞머리 `/pop`이 그 사실을 드러낸다.
   *
   * ⚠ **진입 컨텍스트를 질의 문자열로 받는다.** P-02-01의 현재 후속 경로는 자재 투입이고,
   * 공구 사용으로 들어오는 작업 화면 연결이 따로 없으므로 `entry-context.ts`가 작업지시 주소를
   * 호환 경로로 유지한다. 사번은 셸 값이 없으면 P-CO-01의 작업자 메모리를 읽는다.
   */
  { path: '/pop/tool-usage', element: <ToolUsageScreen /> },
  /*
   * P-05-03 — 금형 QR 라벨 발행(사용자 지시 2026-12-11). 툴 마스터에 등록된 툴에 붙일 QR 라벨을 찍는다. QR 에는 툴코드만
   * 싣고 툴 사용실적(P-05-01)이 그 QR 을 스캔한다. P-06-01 처럼 설계보다 앞선 화면이고 화면 코드도 클라이언트가 이었다.
   *
   * ⚠ **진입에 질의 문자열이 없다** — 단말 공장의 툴 목록으로 시작한다.
   */
  { path: '/pop/tool-label', element: <PopToolLabelScreen /> },
  /*
   * P-02-12 긴급 작업지시는 「작업지시 목록」(P-02-01)의 「긴급」 보기로 합쳤다(#295). 옛 주소는 그 보기로
   * 보낸다 — 단말에 남은 즐겨찾기·바로가기가 진입 화면으로 튕기지 않게. 화면 목록에는 넣지 않는다.
   */
  ...Object.entries(POP_LEGACY_REDIRECTS).map(([path, to]) => ({
    path,
    element: <Navigate to={to} replace />,
  })),
  /*
   * P-05-02 — 비가동은 **설비에 붙지 작업에 붙지 않는다.** 그래서 진입 컨텍스트가 앞의
   * 것들과 다르다: 작업지시가 아니라 설비를 주소로 받는다(`?equipmentId=`).
   *
   * ⚠ POP 단말은 설비에 붙어 있고 그 붙임을 셸이 알려 주는 자리가 아직 없다 — 그 자리가
   * 서면 `screen-params.ts` 하나가 바뀐다.
   */
  { path: '/pop/downtime', element: <DowntimeRegisterScreen /> },
  /*
   * P-01-01 — 자재LOT 등록·라벨 발행. 다른 POP 화면과 같이 셸 밖에 선다.
   *
   * ⛔ **사이드바에 올리지 않는다.** 관리웹 사용자가 메뉴로 찾아가는 곳이 아니라 창고 단말이
   * 고정으로 띄우는 화면이다.
   *
   * ⚠ **사번은 셸이 채운다**(`patterns/pop-identity`). 그 자리가 비어 있으면 이 화면의
   * 등록·인쇄가 사유와 함께 막힌 채 뜬다 — 쓰기가 사번 헤더를 요구하기 때문이며, 모르는
   * 것을 통과로 처리하지 않는다(F-6). `P-CO-01`이 서면 그때 채워진다.
   *
   * ⚠ **단말 게이팅 선차단을 두지 않는다.** 창고 단말은 F-1 적용 범위 밖이고(스펙 §5-5),
   * 출력 권한 집행은 서버의 403이다.
   */
  { path: '/pop/material-lot-label', element: <PopMaterialLotLabelScreen /> },
  /*
   * P-02-14 — 자재 불량 등록(omf-all-around#108 · 설계보다 앞선 화면, 서버 장부 P-52). 투입된 자재 LOT 의
   * 불량을 기록하고 고르면 보류한다. ⛔ 생산 화면(P-02-03)에 붙이지 않은 품질 화면이다(사용자 결정).
   *
   * ⚠ **진입에 질의 문자열이 없다** — LOT 스캔부터 시작한다. 메뉴는 검사 입력 공정 단말에만 뜬다.
   */
  { path: '/pop/material-defect', element: <PopMaterialDefectScreen /> },
  /*
   * P-01-02 분할 LOT 라벨(008 · omf-all-around#289) — 창고 스테이션 모드의 화면이다. 부분 출고가 만든 분할 LOT 에
   * 자재 LOT 라벨을 찍는다(출고 QR 발행은 없앴다). 진입 컨텍스트 없이 단말 공장의 목록을 연다. 주소는 그대로 둔다
   * (단말 메뉴·즐겨찾기가 이 주소를 들고 있다).
   *
   * ⚠ **단말 권한으로 이 주소를 막지 않는다**(통지 #535). 창고 POP 은 단말 기능 구성의 적용
   * 범위 밖이고 집행은 서버의 403 이다.
   */
  { path: '/pop/goods-issue-qr', element: <GoodsIssueQrScreen /> },
  /*
   * P-01-03 반납 입고(피처 019 · omf-all-around#367) — 창고 묶음, 분할 LOT 라벨 바로 뒤. 현장에서 남은 자재를 생산창고로
   * 가져오면 LOT 라벨을 스캔하고 수량을 적어 창고 재고로 되돌린다. W/O 는 묻지 않는다(서버가 귀속).
   *
   * ⚠ **단말 권한으로 이 주소를 막지 않는다.** 탭은 「반납 가능」(`can_return_material`) 단말에만 보이고(서버 화면
   *   정책 · `pop-access`), 집행은 서버의 403 이다.
   */
  { path: '/pop/material-return', element: <PopMaterialReturnScreen /> },
  /*
   * P-04-08 생산 LOT 분리(피처 013 · omf-all-around#303) — 창고 묶음. 제품 창고 생산 LOT 을 수량으로 둘로 나누고
   * 라벨 두 장을 찍는다. 진입 컨텍스트 없이 LOT 스캔부터 시작한다. 집행은 서버(P-04-08 권한 · 라벨 출력 공정)다.
   */
  { path: '/pop/product-lot-split', element: <ProductLotSplitScreen /> },
  /*
   * P-02-01 — **POP 태스크의 시작점이다.** P-CO-01이 지정한 현재 작업자를 이어받고 이 설비에
   * 배포된 작업지시를 골라 세션을 연다. 작업자가 없을 때만 화면 안 입력을 보조 경로로 제공한다.
   * 다른 POP 화면(`/pop/material-input` 등)이 그 세션 위에서 돈다.
   *
   * ⛔ **사이드바에 올리지 않는다.** 관리웹 사용자가 메뉴로 찾아가는 곳이 아니라 설비에
   * 붙은 단말이 고정으로 띄우는 화면이다.
   *
   * ⚠ **진입 컨텍스트를 주소로 받지 않는다** — 단말·공정은 셸의 `patterns/pop-identity`에서,
   * 사번은 그 값이 없으면 P-CO-01의 `patterns/worker-session`에서 읽는다. 「이 설비」는 단말
   * 번호로 서버에 물어 얻는다(`GET /mdm/terminals/{terminalId}` 의 `equipmentId`). 단말 값이
   * 비어 있으면 「이 단말을 확인하지 못했습니다」로 막힌다(F-6).
   */
  { path: '/pop/work-start', element: <WorkStartScreen /> },
  { path: '/pop/rework-results', element: <ReworkResultRegisterScreen /> },
  /* P-02-16 — 반납 처리(현장 반납 · 피처 020 · omf-all-around#370). 「반납 가능」 단말만(화면 안에서 홈으로 보냄). */
  { path: '/pop/field-return', element: <PopFieldReturnScreen /> },
  /*
   * P-02-17 — 작업 이력(사용자 결정 2026-12-09 · 시안 안 A). 기간으로 작업지시(마감 + 진행 중)를 골라 LOT 라벨을
   * 재출력하고 실적 · 자재 투입 · 작업 기록을 본다. 쓰기는 라벨 재출력 하나다.
   *
   * ⚠ **진입에 질의 문자열이 없다** — 최근 7일로 시작한다.
   */
  { path: '/pop/work-history', element: <PopWorkHistoryScreen /> },
  /*
   * P-02-04 — 생산 실적·인식표·생산 LOT 출력·스캔 마감을 한 흐름으로 처리한다.
   *
   * ⭐ **이 화면의 세로 예산에는 슬랙이 0 이다**(헤더 64 + 본문 616 + 액션바 88 = 768 — 스펙
   * §3-1). 관리웹 셸의 상단 바가 위에 얹히면 1024×768 단말에서 본문 아래가 그대로 잘린다.
   *
   * ⚠ **작업지시는 질의 문자열로 받는다**(`?workOrderId=`). P-02-01은 현재 자재 투입으로
   * 이어지므로 생산 실적 진입은 이 호환 경로를 유지한다. 사번은 셸 값 → P-CO-01 작업자 →
   * 기존 `?workerNo=` 순서로 읽는다.
   *
   * ⚠ **단말·공정은 셸이 채운다**(`patterns/pop-identity`). 그 자리가 비어 있는 동안 이 화면은
   * 「단말이 확인되지 않았습니다」로 저장이 막힌 채 뜬다 — 모르는 것을 통과로 처리하지 않는다.
   */
  { path: '/pop/production-result', element: <ProductionFlowScreen /> },
  /*
   * P-02-11 — 러닝체인지 부품 교체 등록. **설비를 멈추지 않고 같은 세션 안에서** 부품을 간다.
   *
   * ⚠ **진입 컨텍스트를 질의 문자열로 받는다**(`?workOrderId=`) — 프로세스상 진입은 메인
   * 작업 화면의 인라인 「부품 교체」이고(스펙 §2), 그 화면이 아직 이 저장소에 없다. 서면
   * `screen-params.ts` 하나가 바뀐다.
   *
   * ⛔ **사이드바에 올리지 않는다.** 관리웹 사용자가 메뉴로 찾아가는 곳이 아니다.
   *
   * ⚠ **계획 분할 지정은 이 주소가 아니다**(§5-5) — 그것은 관리웹에서 지정하면 시스템이
   * 자동 실행하며 화면이 없다. 이 주소가 다루는 것은 **생산 당일 교체** 하나다.
   */
  { path: '/pop/running-change', element: <RunningChangeScreen /> },
  /*
   * P-02-10 — 작업 중단(홀드) 등록. 셸 밖에 서는 POP 태스크 화면이다.
   *
   * ⛔ **세션이 열려 있어야 성립한다**(스펙 §5-2) — 세션 사건의 세션 참조가 NOT NULL 이라
   * 세션 없이는 중단을 기록할 자리가 없다. 그래서 이 주소로 바로 들어와도 세션이 없으면
   * 차단 안내가 선다.
   *
   * ⚠ **작업지시는 질의 문자열로 받는다**(`?workOrderId=`). P-02-01에서 연 세션을 중단하는
   * 화면이지만, 현재 연결은 작업지시 주소를 호환 경로로 유지한다. 사번은 셸의 `pop-identity`
   * → P-CO-01의 `worker-session` 순으로 읽고, 둘 다 비면 기존 주소값을 본다.
   */
  { path: '/pop/work-hold', element: <WorkHoldRegisterScreen /> },
  /*
   * P-06-01 — 창고 적재 위치 QR 라벨 발행. 창고 작업자가 랙·셀에 붙일 **고정 표지**를 만든다.
   *
   * ⭐ **설계보다 앞선 화면이다**(`docs/decisions.md` 결정 16). 고정 설계 `W-06-07` §3은
   * 「물리 인쇄는 개발 범위 밖 · POP 인쇄 화면은 신설하지 않는다」였고, 사용자 지시로 진행한다.
   * 화면 코드도 클라이언트가 부여했다 — 도메인 06(기준정보연계)에 POP 화면이 없어 번호 체계를
   * 그대로 이었다. 설계팀이 다른 코드를 주면 `pop-screen-catalog.ts` 한 줄과 목 권한 세 자리를
   * 바꾼다.
   *
   * ⚠ **진입에 질의 문자열이 없다** — 이 화면이 창고를 고르는 것부터 시작한다.
   *
   * ⛔ **사이드바에 올리지 않는다.** 관리웹 `W-06-07` 이 같은 발행 경로로 라벨 이미지를 만드는
   * 자리를 이미 갖고 있고, 이쪽은 프린터가 붙은 단말에서 찍는 자리다.
   */
  { path: '/pop/location-label', element: <PopLocationLabelScreen /> },
  /*
   * P-06-02 — 재고 조회(사용자 결정 2026-12-02 · 시안 안 B). 창고 POP 단말에서 창고 재고를 품목별 · 위치별로 본다.
   * 조회만 한다. P-06-01 처럼 설계보다 앞선 화면이고 화면 코드도 같은 번호 체계로 이었다. 서버는 창고가 지정된
   * POP 단말에만 이 화면을 준다.
   *
   * ⚠ **진입에 질의 문자열이 없다** — 단말 창고로 시작한다.
   */
  { path: '/pop/stock', element: <PopStockInquiryScreen /> },
  /*
   * P-06-03 — 직접 등록 LOT 라벨(omf-all-around#376). 재고 직접 등록이 만든 LOT 의 라벨을 찍고, 사유와 함께 재인쇄한다.
   * 자재는 자재 LOT 라벨, 생산·반제품은 생산 LOT 라벨이다(서버 `documentTypeCode`). 진입에 질의 문자열이 없다.
   */
  { path: '/pop/direct-lot-label', element: <PopDirectLotLabelScreen /> },
  /*
   * P-06-04 — 라벨 발행 이력(사용자 결정 2026-12-09). 이 단말 공장에서 찍은 자재 LOT · 생산 LOT · 위치 라벨의
   * 발행 기록을 기간 · 종류 · 결과로 찾아본다.
   *
   * ⚠ **진입에 질의 문자열이 없다** — 최근 7일로 시작한다.
   */
  { path: '/pop/label-history', element: <PopLabelHistoryScreen /> },
  /*
   * P-04-09 — 출하 이력(사용자 결정 2026-12-09 · 2차). 출하를 마친 전표를 기간으로 찾아 고객 · 품목 · LOT 을 본다.
   *
   * ⚠ **진입에 질의 문자열이 없다** — 최근 7일로 시작한다.
   */
  { path: '/pop/shipment-history', element: <PopShipmentHistoryScreen /> },
  /*
   * P-04-10 — 검사 이력(사용자 결정 2026-12-09 · 2차). 출하검사에서 판정한 의뢰를 기간으로 찾아 LOT 별 판정을 본다.
   *
   * ⚠ **진입에 질의 문자열이 없다** — 최근 7일로 시작한다.
   */
  { path: '/pop/inspection-history', element: <PopInspectionHistoryScreen /> },
  /*
   * P-04-06 — OQC 출하검사 판정(omf-all-around#109 · 설계보다 앞선 화면, 서버 장부 P-80).
   * 관리웹 W-04-03 과 같은 판정을 현장 단말에서 낸다. 화면 코드도 사용자 결정으로 부여했다.
   *
   * ⚠ **진입에 질의 문자열이 없다** — 판정 대기 목록에서 의뢰를 고른다. 메뉴에는 검사 입력
   * 공정 단말에만 뜬다(서버 `can_input_inspection`).
   */
  { path: '/pop/oqc-inspection', element: <PopOqcInspectionScreen /> },
  /*
   * P-04-07 — 출하 완료(피처 010 · omf-all-around#305). 관리웹 W-04-04 출하 처리를 대신한다 — 출하 지시서
   * 코드(PDA 화면 QR · 인쇄 QR)를 스캔하거나 찾아 열고 [출하 완료] 한 번으로 출하를 끝낸다.
   *
   * ⚠ **진입에 질의 문자열이 없다** — 스캔·찾기부터 시작한다. 공정 플래그 없이 늘 열리는 화면이다(서버
   *   권한 목록에 P-04-07). 완료는 POP 단말만 할 수 있다 — 집행은 서버의 403 이다.
   */
  { path: '/pop/shipment-complete', element: <PopShipmentCompleteScreen /> },
];
