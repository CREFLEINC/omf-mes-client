import { Button, Dialog } from '@crefle/web-ui';

/**
 * 자동 분배 도움말 — 화면 그림 설명(사용자 결정 2026-12-02 「B」). 사용 순서 네 단계와, 미리보기 표를 작게 그린 그림에 번호를
 * 달고 한 줄씩 설명한다. 긴 규칙 · 설명 문단은 두지 않는다(사용자 지시 2026-12-02 「필요한 것만 남겨」).
 */
const Marker = ({ n }: { n: number }) => (
  <span className="dist-help-marker" aria-hidden="true">
    {n}
  </span>
);

const STEPS = ['조건 입력', '미리보기 확인', '분배안 적용', '계획 저장'] as const;

const LEGEND = [
  ['칸 수량', '직접 고칠 수 있습니다.'],
  ['/ 780', '그 교대의 최대 생산 가능 수량입니다.'],
  ['회색 칸', '다른 W/O 계획이 있어 분배하지 않습니다.'],
  ['빗금 칸', '휴일이라 분배하지 않습니다.'],
  ['일 합계', '그 날 분배한 수량의 합입니다.'],
] as const;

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
    <div className="dist-help">
      {/*
       * 사용 순서 — 상자를 나란히 두면 누를 수 있는 탭처럼 보여(사용자 지적 2026-12-02 「탭이야?」) 제목을 달고 화살표로 잇는
       * 한 줄 흐름으로 둔다.
       */}
      <section aria-labelledby="dist-help-order">
        <h3 id="dist-help-order">사용 순서</h3>
        <ol className="dist-help-steps" aria-label="사용 순서">
          {STEPS.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="dist-help-read">
        <h3 id="dist-help-read">미리보기 읽는 법</h3>
        <div className="dist-help-figure">
          <table className="dist-calendar-table dist-help-sample" aria-hidden="true">
            <thead>
              <tr>
                <th>교대</th>
                <th>12-02 수</th>
                <th>12-03 목</th>
                <th>12-06 일</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th>DAY</th>
                <td className="is-filled">
                  <div className="dist-cell-qty">
                    <span className="dist-help-input">
                      300
                      <Marker n={1} />
                    </span>
                    <span className="dist-cell-capacity">
                      / 780
                      <Marker n={2} />
                    </span>
                  </div>
                  <div className="dist-cell-bar">
                    <span style={{ width: '38%' }} />
                  </div>
                </td>
                <td className="is-taken">
                  <span className="dist-cell-taken-item">
                    AD9001-00041
                    <Marker n={3} />
                  </span>
                  <span className="dist-cell-taken-qty">390</span>
                </td>
                <td className="is-holiday">
                  <span className="dist-cell-holiday">
                    휴일
                    <Marker n={4} />
                  </span>
                </td>
              </tr>
            </tbody>
            <tfoot>
              <tr>
                <th>일 합계</th>
                <td>
                  <span className="dist-calendar-total">
                    300 EA
                    <Marker n={5} />
                  </span>
                </td>
                <td>
                  <span className="dist-calendar-total">0 EA</span>
                </td>
                <td>
                  <span className="dist-calendar-total">0 EA</span>
                </td>
              </tr>
            </tfoot>
          </table>
          <ol className="dist-help-legend">
            {LEGEND.map(([name, text], index) => (
              <li key={name}>
                <Marker n={index + 1} />
                <strong>{name}</strong>
                <span className="dist-help-legend-text">{text}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </div>
  </Dialog>
);
