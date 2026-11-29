import { Activity, AlertTriangle, Bell, ChevronLeft, Droplets, Gauge, ShieldCheck, Waves, Zap } from 'lucide-react'
import { Localized } from '../Localized'
import { PageTitle } from '../components/PageTitle'
import type { ShellProps } from '../types'

export function PresentationPage(props: ShellProps) {
  return (
    <Localized lang={props.lang}>
    <main className="presentation-view">
      <PageTitle
        title="عرض المشروع "
        subtitle="نموذج أولي برمجي يعتمد على بيانات محاكاة، ولا يتصل حالياً بحساسات حقيقية."
        action={<span className="simulation-chip">وضع العرض · بيانات تجريبية</span>}
        lang={props.lang}
        source="simulation"
      />

      <div className="dashboard-grid">
        <article className="panel">
          <span className="eyebrow">المشكلة</span>
          <h2>الهدر يظهر غالباً بعد وصول الفاتورة</h2>
          <p>التدفق غير الطبيعي أو تشغيل المعدات خارج الجدول قد يرفع مصاريف الأنشطة الصغيرة.</p>
        </article>
        <article className="panel">
          <span className="eyebrow">الحل</span>
          <h2>قياس، اكتشاف، تنبيه، ثم توفير</h2>
          <p>يعرض النموذج قراءة الاستهلاك ويقارنها بالحدود، ثم يقدر الخسارة ويقترح إجراءً.</p>
        </article>
      </div>

      <article className="panel presentation-flow">
        <h2>كيف يعمل النظام</h2>
        <div className="flow-steps">
          <span>
            <Gauge />
            قياس الاستهلاك
          </span>
          <ChevronLeft />
          <span>
            <Activity />
            تحليل البيانات
          </span>
          <ChevronLeft />
          <span>
            <AlertTriangle />
            اكتشاف الخلل
          </span>
          <ChevronLeft />
          <span>
            <Bell />
            إرسال التنبيه
          </span>
          <ChevronLeft />
          <span>
            <Waves />
            التدخل والتوفير
          </span>
        </div>
      </article>

      <div className="scenario-grid">
        <button disabled={props.simulationSaving} className="scenario" onClick={() => props.startScenario('water')}>
          <div className="scenario-icon blue">
            <Droplets />
          </div>
          <div>
            <h3>اعرض اكتشاف تسرب</h3>
            <p>تدفق محاكى: 2 إلى 10 لترات في الدقيقة.</p>
          </div>
          <span>بدء العرض</span>
        </button>

        <button disabled={props.simulationSaving} className="scenario" onClick={() => props.startScenario('electric')}>
          <div className="scenario-icon orange">
            <Zap />
          </div>
          <div>
            <h3>اعرض هدر الكهرباء</h3>
            <p>استهلاك محاكى لمضخة خارج وقت العمل.</p>
          </div>
          <span>بدء العرض</span>
        </button>

        <button disabled={props.simulationSaving} className="scenario" onClick={props.resolveProblem}>
          <div className="scenario-icon green">
            <ShieldCheck />
          </div>
          <div>
            <h3>اعرض نتيجة الإصلاح</h3>
            <p>إغلاق التنبيه وتسجيل أثر التدخل.</p>
          </div>
          <span>تطبيق الإجراء</span>
        </button>
      </div>

      {props.simulationError && <p className="service-message error" role="alert">{props.simulationError}</p>}

      <div className="presentation-note">
        <strong>المرحلة الحالية:</strong> نموذج أولي بقراءات محاكاة. الربط المستقبلي المقترح: ESP32، حساس التدفق،
        وحدات قياس الكهرباء، وواجهة API أو MQTT.
      </div>
    </main>
    </Localized>
  )
}
