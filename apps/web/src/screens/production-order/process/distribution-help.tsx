import { Button, Dialog } from '@crefle/web-ui';

/** 자동 분배 도움말 — 교대 달력 안(사용자 결정 2026-12-02 「C안」). */
export const DistributionHelp = ({ onClose }: { onClose: () => void }) => (
  <Dialog
    className="dialog-icon-help"
    open
    size="lg"
    title="자동 분배 도움말"
    onClose={onClose}
    footer={
      <Button variant="outlined" onClick={onClose}>
        닫기
      </Button>
    }
  >
    <div className="erp-wo-distribution-help">
      <p className="erp-wo-distribution-help-intro">
        생산 라인, 분배 기간, 교대에 수량을 나누어 생산계획을 추가합니다.
      </p>
      <section aria-labelledby="distribution-help-flow">
        <h3 id="distribution-help-flow">사용 순서</h3>
        <ol className="erp-wo-distribution-help-flow">
          <li>
            <strong>조건 입력</strong>
            <span>생산 라인, 분배 기간, 교대, 분배 수량을 입력합니다.</span>
          </li>
          <li>
            <strong>교대 달력 확인</strong>
            <span>조건을 바꾸면 날짜와 교대별 분배가 바로 다시 계산됩니다.</span>
          </li>
          <li>
            <strong>분배안 적용</strong>
            <span>분배안을 미저장 계획으로 추가합니다.</span>
          </li>
          <li>
            <strong>계획 저장 및 확정</strong>
            <span>계획을 저장하고 확인 후 확정합니다.</span>
          </li>
        </ol>
      </section>
      <section aria-labelledby="distribution-help-shift">
        <h3 id="distribution-help-shift">교대</h3>
        <p>
          주야간 모두를 고르면 하루를 주간 계획과 야간 계획으로 나눕니다. 주간이나 야간을 고르면 그
          교대에만 분배합니다. 한 생산 라인의 같은 날 같은 교대에는 계획을 하나만 둡니다.
        </p>
      </section>
      <section aria-labelledby="distribution-help-capacity">
        <h3 id="distribution-help-capacity">최대 생산 가능 수량</h3>
        <p>
          Routing의 모든 공정에 표준 C/T가 있으면 교대 가동 시간(휴식 제외)에서 생산 전환 시간을
          빼고 병목 공정의 표준 C/T로 나눈 뒤 기준 수량을 곱한 값이 칸의 최대 수량입니다. 앞 날짜의
          주간부터 최대 수량까지 채우고 남은 수량은 다음 교대로 넘깁니다. 표준 C/T가 없으면 교대
          칸마다 똑같이 나누고 나머지는 앞 칸부터 배정합니다.
        </p>
        <p>
          같은 라인의 앞 계획과 품목이 다르면 퍼징 시간을, 금형이 다르면 금형 교체 시간을 그 칸의
          가동 시간에서 빼고 칸에 「퍼징 15분」처럼 적습니다. 라인에 앞 계획이 없거나 시간을 0으로
          두면 빼지 않습니다. 기본값은{' '}
          {'품목·BOM 정보의 설비·금형 탭' /* ui-check-ignore: C-13 메뉴와 탭 이름 그대로 */}에서
          정하고, 분배 조건에서 이번 분배만 고칠 수 있습니다.
        </p>
      </section>
      <section aria-labelledby="distribution-help-rules">
        <h3 id="distribution-help-rules">분배할 때 확인할 규칙</h3>
        <ul>
          <li>
            <strong>기간은 시작일과 종료일을 모두 포함합니다.</strong> 휴일은 빗금 칸으로 보이며
            분배하지 않습니다. 작업 캘린더가 정해지지 않은 날은 일요일을 휴일로 봅니다. 휴일 포함을
            켜면 휴일에도 분배합니다.
          </li>
          <li>
            <strong>계획이 있는 칸은 건너뜁니다.</strong> 다른 ERP W/O 계획이나 이 화면의 계획이
            있는 칸에는 계획 있음과 그 번호가 보입니다.
          </li>
          <li>
            <strong>달력 칸에서 수량을 고칠 수 있습니다.</strong> 고친 수량의 합계는 미계획 수량을
            넘을 수 없습니다.
          </li>
          <li>
            <strong>생산 라인과 수량은 사용자가 판단합니다.</strong> 설비 가용 여부, 자재 재고와
            납기를 계산해 최적의 계획을 찾는 기능은 아닙니다.
          </li>
        </ul>
      </section>
      <p className="erp-wo-distribution-help-note">
        처음 열면 편성 대기 수량과 ERP 시작일을 기준으로 7일이 보입니다. ERP 시작일이 없거나
        과거이면 오늘부터입니다. 분배안 적용만으로 계획이 저장되거나 확정되지는 않습니다.
      </p>
    </div>
  </Dialog>
);
