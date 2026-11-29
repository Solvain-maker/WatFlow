import type { CSSProperties } from 'react'
import { Localized } from '../Localized'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { AlertTriangle, BarChart3, Bolt, Droplets, Waves, Zap } from 'lucide-react'
import { PageTitle } from '../components/PageTitle'
import { SourceBadge } from '../components/SourceBadge'
import { ElectricityStatusNotice } from '../components/ElectricityStatusNotice'
import type { ShellProps } from '../types'

export function ResourcePage(props: ShellProps & { resource: 'water' | 'electric' }) {
  const water = props.resource === 'water'
  const normal = water ? 2 : 4.5
  const current = water ? props.waterFlow : props.mode === 'electric' ? 7.2 : 4.5
  const hourly = water
    ? props.mode === 'water'
      ? [2, 1.8, 2.1, 2, 2.3, 10, 9.5, 6.2, 3.1, 2, 2.2, 2]
      : [2, 1.8, 2.1, 2, 2.3, 2, 2.1, 1.9, 2, 2.2, 2.1, 2]
    : props.mode === 'electric'
      ? [3.8, 3.5, 3.6, 4, 4.2, 7.2, 6.8, 5.5, 4.7, 4.3, 4.1, 4]
      : [3.8, 3.5, 3.6, 4, 4.2, 4, 4.1, 3.9, 4.2, 4.3, 4.1, 4]
  const chartData = hourly.map((v, i) => ({ hour: `${i}:00`, value: v }))
  const readings = props.simulatedWeek
  const daily = readings.at(-1)?.[water ? 'water' : 'electric'] || 0
  const weekly = readings.reduce((sum, row) => sum + row[water ? 'water' : 'electric'], 0)
  const monthly = (weekly / Math.max(readings.length, 1)) * 30
  const tariff = water ? props.waterTariff : props.electricTariff

  const kpis = water
    ? [
        ['الاستهلاك اليومي', `${daily.toFixed(1)} m³`, Droplets, 'blue'],
        ['الاستهلاك الشهري التقديري', `${monthly.toFixed(1)} m³`, Waves, 'green'],
        ['التكلفة التقديرية', `${(monthly * tariff).toFixed(2)} ${props.currency}`, BarChart3, 'orange'],
      ]
    : [
        ['الاستهلاك اليومي', `${daily.toFixed(1)} kWh`, Zap, 'orange'],
        ['الاستهلاك الشهري التقديري', `${monthly.toFixed(1)} kWh`, Bolt, 'blue'],
        ['التكلفة التقديرية', `${(monthly * tariff).toFixed(2)} ${props.currency}`, BarChart3, 'red'],
      ]

  return (
    <Localized lang={props.lang}>
    <>
      <PageTitle
        title={water ? 'مراقبة المياه' : 'مراقبة الكهرباء'}
        subtitle={water ? 'تتبع التدفق والاستهلاك المائي' : 'متابعة الاستهلاك والطاقة الكهربائية'}
        lang={props.lang}
        source="simulation"
      />

      {!water && <ElectricityStatusNotice lang={props.lang} />}

      <div className="kpi-grid three">
        {kpis.map(([label, value, Icon, color]: any) => (
          <article className="kpi-card resource-kpi-card" key={label}>
            <div className={`kpi-icon ${color}`}>
              <Icon />
            </div>
            <div className="kpi-main">
              <div>
                <span>{label}</span>
                <strong>{value}</strong>
              </div>
            </div>
            <SourceBadge lang={props.lang} source={props.mode === 'normal' ? props.dataSource : 'simulation'} />
          </article>
        ))}
      </div>

      <div className="resource-grid">
        <article className="panel">
          <div className="panel-head">
            <h3>{water ? 'تدفق المياه حسب الساعة' : 'الاستطاعة الكهربائية حسب الساعة'}</h3>
            <SourceBadge lang={props.lang} source="simulation" />
          </div>
          <ResponsiveContainer width="100%" height={300}>
            <LineChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="hour" />
              <YAxis />
              <Tooltip />
              <Line type="monotone" dataKey="value" stroke={water ? '#0ea5e9' : '#f59e0b'} strokeWidth={3} dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        </article>

        <article className={`meter-card ${props.mode === 'normal' ? 'normal' : water ? 'danger' : 'warning'}`}>
          <div className="meter-head">
            <span>مؤشر توضيحي للمحاكاة</span>
            <SourceBadge lang={props.lang} source="simulation" />
            <b>{props.mode === 'normal' ? 'طبيعي' : 'غير طبيعي'}</b>
          </div>
          <div className="gauge">
            <div
              className="gauge-ring"
              style={{ '--value': `${Math.min((current / 12) * 100, 100)}%` } as CSSProperties}
            >
              <div>
                <strong>{current}</strong>
                <span>{water ? 'لتر/دقيقة' : 'kWh'}</span>
              </div>
            </div>
          </div>
          <div className="meter-details">
            <div>
              <span>المعدل الطبيعي</span>
              <strong>
                {normal} {water ? 'لتر/د' : 'kWh'}
              </strong>
            </div>
            <div>
              <span>{water ? 'المدة غير الطبيعية' : 'الفائض'}</span>
              <strong>
                {water ? `${props.mode === 'water' ? props.simulationMinutes : 0} دقيقة` : `${props.electricWaste} kWh`}
              </strong>
            </div>
          </div>
        </article>
      </div>

      {((water && props.mode === 'water') || (!water && props.mode === 'electric')) && (
        <article className="warning-banner">
          <div className="warning-icon">
            <AlertTriangle />
          </div>
          <div>
            <h3>{water ? 'تحذير: تم اكتشاف احتمال وجود تسرب للمياه!' : 'تم اكتشاف تشغيل كهربائي غير طبيعي!'}</h3>
            <p>
              {water
                ? `تم رصد تدفق قدره 10 لترات/دقيقة لمدة ${props.simulationMinutes} دقيقة.`
                : 'تعمل مضخة المياه خارج أوقات التشغيل المحددة.'}
            </p>
          </div>
          <div className="loss-box">
            <span>الهدر المقدر</span>
            <strong>{water ? `${props.waterWasted} لتر` : `${props.electricWaste.toFixed(2)} kWh`}</strong>
            <small>
              {water ? props.waterLossCost.toFixed(2) : props.electricLossCost.toFixed(2)} {props.currency}
            </small>
          </div>
        </article>
      )}
    </>
    </Localized>
  )
}
