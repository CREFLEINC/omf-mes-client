import { Button, Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

const t = messages.erpWoDistribution.help;

const Marker = ({ n }: { n: number }) => (
  <span className="dist-help-marker" aria-hidden="true">
    {n}
  </span>
);

const STEPS = t.steps;

const LEGEND = t.legend;

export const DistributionHelp = ({ onClose }: { onClose: () => void }) => (
  <Dialog
    className="dialog-icon-help"
    open
    size="lg"
    title={t.title}
    onClose={onClose}
    footer={
      <Button variant="outlined" onClick={onClose}>
        {t.close}
      </Button>
    }
  >
    <div className="dist-help">
      <section aria-labelledby="dist-help-order">
        <h3 id="dist-help-order">{t.order}</h3>
        <ol className="dist-help-steps" aria-label={t.order}>
          {STEPS.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="dist-help-read">
        <h3 id="dist-help-read">{t.read}</h3>
        <div className="dist-help-figure">
          <table className="dist-calendar-table dist-help-sample" aria-hidden="true">
            <thead>
              <tr>
                <th>{t.shift}</th>
                {t.sampleDates.map((date) => (
                  <th key={date}>{date}</th>
                ))}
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
                      / 780 EA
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
                  <span className="dist-cell-taken-qty">390 EA</span>
                </td>
                <td className="is-holiday">
                  <span className="dist-cell-holiday">
                    {t.holiday}
                    <Marker n={4} />
                  </span>
                </td>
              </tr>
            </tbody>
            <tfoot>
              <tr>
                <th>{t.dayTotal}</th>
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
