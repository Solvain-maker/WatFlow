import { useEffect, useState } from 'react'
import { Localized } from '../Localized'
import { Activity, AlertTriangle, Bell, Droplets, Gauge, Lightbulb, ShieldCheck, Waves, Zap } from 'lucide-react'
import { PageTitle } from '../components/PageTitle'
import { api } from '../lib/api'
import type { Mode, ShellProps } from '../types'
import { SourceBadge } from '../components/SourceBadge'

export function SimulationPage(props: ShellProps) {
  const [activeAlerts, setActiveAlerts] = useState(0)

  useEffect(() => {
    let alive = true
    const load = () =>
      api('/alerts?source=simulation')
        .then((rows: any[]) => {
          if (alive) setActiveAlerts(rows.filter(row => row.status !== 'resolved').length)
        })
        .catch(() => {})
    load()
    const onAlertsUpdated = () => load()
    window.addEventListener('dlww-alerts-updated', onAlertsUpdated)
    return () => {
      alive = false
      window.removeEventListener('dlww-alerts-updated', onAlertsUpdated)
    }
  }, [])

  const start = (mode: Mode) => props.startScenario(mode)

  return (
    <Localized lang={props.lang}>
    <>
      <PageTitle
        title="المحاكاة التجريبية للنظام"
        subtitle="عرض تفاعلي لحالات اكتشاف الهدر ومعالجته"
        lang={props.lang}
        source="simulation"
      />

      <div className="simulation-status" dir="rtl">
        <div className="simulation-state">
          <span className={props.running ? 'live-dot active' : 'live-dot'} />
          <div>
            <small>حالة المحاكاة</small>
            <strong>
              {props.mode === 'normal'
                ? 'تشغيل طبيعي'
                : props.mode === 'water'
                  ? 'تم اكتشاف تسرب للمياه'
                  : 'تم اكتشاف هدر الكهرباء'}
            </strong>
          </div>
        </div>
        <div className="simulation-controls">
          <button className="control secondary" onClick={() => props.setRunning(!props.running)}>
            {props.running ? 'إيقاف مؤقت' : 'بدء المحاكاة'}
          </button>
          <button className="control" onClick={() => props.startScenario('normal')}>
            إعادة ضبط
          </button>
        </div>
      </div>

      {props.simulationError && <p className="service-message error" role="alert">{props.simulationError}</p>}

      <div className="scenario-grid" dir="rtl">
        <button disabled={props.simulationSaving} className={props.mode === 'water' ? 'scenario active-water' : 'scenario'} onClick={() => start('water')}>
          <div className="scenario-icon blue">
            <Droplets />
          </div>
          <div>
            <h3>تسرب المياه</h3>
            <p>ارتفاع التدفق من 2 إلى 10 لتر/دقيقة</p>
          </div>
          <span>تشغيل السيناريو</span>
        </button>

        <button
          className={props.mode === 'electric' ? 'scenario active-electric' : 'scenario'}
          disabled={props.simulationSaving}
          onClick={() => start('electric')}
        >
          <div className="scenario-icon orange">
            <Zap />
          </div>
          <div>
            <h3>هدر الكهرباء</h3>
            <p>تشغيل المضخة خارج أوقات العمل</p>
          </div>
          <span>تشغيل السيناريو</span>
        </button>

        <button disabled={props.simulationSaving} className={props.mode === 'normal' ? 'scenario active-normal' : 'scenario'} onClick={() => start('normal')}>
          <div className="scenario-icon green">
            <ShieldCheck />
          </div>
          <div>
            <h3>التشغيل الطبيعي</h3>
            <p>جميع المعدات ضمن المعدلات العادية</p>
          </div>
          <span>عرض الحالة</span>
        </button>
      </div>

      <div className="simulation-workspace" dir="rtl">
        <article className="panel simulation-result-panel">
          <div className="panel-head">
            <h3>النتيجة المباشرة</h3>
            <span className="badge blue">محاكاة</span>
          </div>
          {props.mode === 'normal' ? (
            <div className="normal-result">
              <div className="success-ring">
                <ShieldCheck />
              </div>
              <h3>النظام يعمل بشكل طبيعي</h3>
              <p>لم يتم تسجيل أي استهلاك غير عادي.</p>
            </div>
          ) : props.mode === 'water' ? (
            <div className="leak-result">
              <div className="result-metrics" dir="rtl">
                <div className="result-metric">
                  <span>التدفق الحالي</span>
                  <strong>
                    <bdi dir="ltr">10</bdi>
                    <small>لتر/دقيقة</small>
                  </strong>
                </div>
                <div className="result-metric">
                  <span>المياه المهدورة</span>
                  <strong>
                    <bdi dir="ltr">{props.waterWasted}</bdi>
                    <small>لتر</small>
                  </strong>
                </div>
                <div className="result-metric">
                  <span>الخسارة التقديرية</span>
                  <strong>
                    <bdi dir="ltr">
                      {props.waterLossCost.toFixed(2)} {props.currency}
                    </bdi>
                  </strong>
                </div>
              </div>
              <div className="proposed-action" dir="rtl">
                <div className="proposed-icon">
                  <Lightbulb />
                </div>
                <div>
                  <strong>الإجراء المقترح</strong>
                  <p>فحص الأنابيب والصنابير وإغلاق مصدر التسرب.</p>
                </div>
              </div>
              <button disabled={props.simulationSaving} className="btn primary action-button" onClick={props.resolveProblem}>
                محاكاة التدخل والإصلاح
              </button>
            </div>
          ) : (
            <div className="leak-result">
              <div className="result-metrics" dir="rtl">
                <div className="result-metric">
                  <span>الاستهلاك الحالي</span>
                  <strong>
                    <bdi dir="ltr">7.2 kWh</bdi>
                  </strong>
                </div>
                <div className="result-metric">
                  <span>الطاقة الإضافية</span>
                  <strong>
                    <bdi dir="ltr">{props.electricWaste.toFixed(2)} kWh</bdi>
                  </strong>
                </div>
                <div className="result-metric">
                  <span>الخسارة التقديرية</span>
                  <strong>
                    <bdi dir="ltr">
                      {props.electricLossCost.toFixed(2)} {props.currency}
                    </bdi>
                  </strong>
                </div>
              </div>
              <div className="proposed-action" dir="rtl">
                <div className="proposed-icon">
                  <Lightbulb />
                </div>
                <div>
                  <strong>الإجراء المقترح</strong>
                  <p>ضبط جدول التشغيل وإيقاف المضخة خارج الساعات المحددة.</p>
                </div>
              </div>
              <button disabled={props.simulationSaving} className="btn primary action-button" onClick={props.resolveProblem}>
                تطبيق التحسين التجريبي
              </button>
            </div>
          )}
        </article>

        <article className="panel simulation-process-panel">
          <div className="panel-head">
            <h3>خط البيانات الموحد</h3>
            <SourceBadge lang={props.lang} source="simulation" />
          </div>
          <div className="flow-steps simulation-flow" dir="rtl">
            <div className="flow-step">
              <Gauge />
              <span>القياس</span>
            </div>
            <div className="flow-step">
              <Activity />
              <span>التحليل</span>
            </div>
            <div className="flow-step">
              <AlertTriangle />
              <span>اكتشاف الخلل</span>
            </div>
            <div className="flow-step">
              <Bell />
              <span>التنبيه</span>
            </div>
            <div className="flow-step">
              <Waves />
              <span>التدخل</span>
            </div>
          </div>
          <div className="simulation-linked" dir="rtl">
            <div className="linked-reading">
              <span className="blue-dot" />
              <span>قراءات الماء</span>
              <strong>
                <bdi dir="ltr">{props.mode === 'water' ? 10 : 2} ل/د</bdi>
              </strong>
            </div>
            <div className="linked-reading">
              <span className="orange-dot" />
              <span>قراءات الكهرباء</span>
              <strong>
                <bdi dir="ltr">{props.mode === 'electric' ? 7.2 : 4.5} kWh</bdi>
              </strong>
            </div>
            <div className="linked-reading">
              <span className="green-dot" />
              <span>تنبيهات نشطة</span>
              <strong>
                <bdi dir="ltr">{activeAlerts}</bdi>
              </strong>
            </div>
          </div>
        </article>
      </div>
    </>
    </Localized>
  )
}
