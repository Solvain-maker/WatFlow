import { useEffect, useState } from 'react'
import { Localized } from '../Localized'
import { useNavigate } from 'react-router-dom'
import {
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Activity, AlertTriangle, BarChart3, ChevronLeft, Download, Droplets, Zap } from 'lucide-react'
import { PageTitle } from '../components/PageTitle'
import { api, apiAll, casablancaDateKey, casablancaMidnightUtc, downloadCsv, shiftDateKey } from '../lib/api'
import type { ShellProps } from '../types'
import { SourceBadge } from '../components/SourceBadge'
import { ElectricityStatusNotice } from '../components/ElectricityStatusNotice'

const distributionColors = ['#0ea5e9', '#14b8a6', '#f59e0b', '#6366f1']

export function DashboardPage(props: ShellProps) {
  const navigate = useNavigate()
  const [alerts, setAlerts] = useState<any[]>([])
  const [distributionResource, setDistributionResource] = useState<'water' | 'electric'>('water')
  const [consumptionRows, setConsumptionRows] = useState<any[]>([])

  useEffect(() => {
    let alive = true
    const load = () =>
      api(props.mode === 'normal' ? '/alerts?source=active' : '/alerts?source=simulation')
        .then((rows: any[]) => {
          if (alive) setAlerts(rows)
        })
        .catch(() => {})
    load()
    const onAlertsUpdated = () => load()
    window.addEventListener('dlww-alerts-updated', onAlertsUpdated)
    return () => {
      alive = false
      window.removeEventListener('dlww-alerts-updated', onAlertsUpdated)
    }
  }, [props.mode])

  useEffect(() => {
    let alive = true
    const today = casablancaDateKey(new Date())
    const from = casablancaMidnightUtc(shiftDateKey(today, -6))
    const before = casablancaMidnightUtc(shiftDateKey(today, 1))
    apiAll(`/consumption?source=active&from=${encodeURIComponent(from)}&before=${encodeURIComponent(before)}`)
      .then((rows: any[]) => {
        if (alive) setConsumptionRows(rows)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])

  const activeAlerts = alerts.filter(alert => alert.status !== 'resolved').length
  const urgentAlert = alerts.find(alert => alert.status !== 'resolved' && alert.severity === 'مرتفع')
  const offlineEquipment = props.equipment.filter(item => item.status === 'offline').length
  const hasLiveReadings = consumptionRows.some(row => Number(row.simulation_flag) === 0)
  const pageSource = props.mode !== 'normal' ? 'simulation' : props.dataSource
  const latest = props.simulatedWeek.at(-1) || { water: 0, electric: 0 }
  const chartData = props.simulatedWeek.map(point => {
    const dayRows = point.date
      ? consumptionRows.filter(row => casablancaDateKey(new Date(row.timestamp)) === point.date)
      : []
    return {
      ...point,
      water: point.date && !dayRows.some(row => row.resource_type === 'water') ? null : point.water,
      electric: point.date && !dayRows.some(row => row.resource_type === 'electric') ? null : point.electric,
    }
  })
  const emptyChartDays = chartData.filter(point => point.water === null && point.electric === null).length

  const exportSummary = () => {
    downloadCsv('dlww-summary.csv', [
      ['المؤشر', 'القيمة'],
      ['استهلاك الماء اليومي (m3)', latest.water.toFixed(2)],
      ['استهلاك الكهرباء اليومي (kWh)', latest.electric.toFixed(2)],
      [`الخسارة الحالية (${props.currency})`, props.totalLoss.toFixed(2)],
      ['التنبيهات النشطة', String(activeAlerts)],
      ['مصدر البيانات', hasLiveReadings ? 'بيانات حية' : 'محاكاة تجريبية'],
    ])
  }

  const distributionTotals = new Map<string, number>()
  consumptionRows
    .filter(row => row.resource_type === distributionResource)
    .forEach(row => {
      const equipmentName = row.equipment_name || 'معدات غير محددة'
      distributionTotals.set(
        equipmentName,
        (distributionTotals.get(equipmentName) || 0) + Number(row.consumption_value || 0),
      )
    })
  const distributionTotal = Array.from(distributionTotals.values()).reduce((sum, value) => sum + value, 0)
  const distribution = Array.from(distributionTotals, ([name, value]) => ({
    name,
    value: distributionTotal ? (value / distributionTotal) * 100 : 0,
  }))

  const cards = [
    {
      label: 'استهلاك المياه',
      value: `${latest.water.toFixed(1)} m³`,
      sub: props.mode !== 'normal' ? 'اليوم · سيناريو محاكاة' : hasLiveReadings ? 'اليوم · قراءات فعلية' : props.dataSource === 'simulation' ? 'اليوم · بيانات تجريبية' : 'لا توجد قراءات',
      icon: Droplets,
      color: 'blue',
      change: props.mode === 'water' ? 'استهلاك مرتفع' : 'ضمن النطاق',
    },
    {
      label: 'استهلاك الكهرباء',
      value: `${latest.electric.toFixed(1)} kWh`,
      sub: props.mode !== 'normal' ? 'اليوم · سيناريو محاكاة' : hasLiveReadings ? 'اليوم · قراءات فعلية' : props.dataSource === 'simulation' ? 'اليوم · بيانات تجريبية' : 'لا توجد قراءات',
      icon: Zap,
      color: 'orange',
      change: props.mode === 'electric' ? 'استهلاك مرتفع' : 'ضمن النطاق',
    },
    {
      label: 'الخسائر المالية',
      value: `${props.totalLoss.toFixed(2)} ${props.currency}`,
      sub: 'التقدير اليومي',
      icon: BarChart3,
      color: 'red',
      change: 'هدر محتمل',
    },
    {
      label: 'حالة النظام',
      value: `${props.equipment.length} معدات`,
      sub: props.lang === 'fr' ? `${activeAlerts} ${activeAlerts === 1 ? 'alerte active' : 'alertes actives'} ? ${props.dataSource === 'empty' ? 'Aucune lecture' : props.dataSource === 'simulation' ? 'Simulation' : 'Source r?elle'}` : `${activeAlerts} \u062a\u0646\u0628\u064a\u0647\u0627\u062a \u0646\u0634\u0637\u0629 ? ${props.dataSource === 'empty' ? '\u0644\u0627 \u062a\u0648\u062c\u062f \u0642\u0631\u0627\u0621\u0627\u062a' : props.dataSource === 'simulation' ? '\u0645\u062d\u0627\u0643\u0627\u0629' : '\u0645\u0635\u062f\u0631 \u0641\u0639\u0644\u064a'}`,
      icon: Activity,
      color: 'green',
      change: hasLiveReadings ? 'بيانات حية' : 'بيانات محاكاة',
    },
  ]

  return (
    <Localized lang={props.lang}>
    <>
      <PageTitle
        title="لوحة التحكم"
        subtitle="نظرة عامة على استهلاك المؤسسة"
        lang={props.lang}
        source={pageSource}
        action={
          <div className="report-actions">
            <button type="button" className="btn outline" onClick={exportSummary}>
              <Download size={17} />
              تصدير الملخص
            </button>
          </div>
        }
      />

      <ElectricityStatusNotice lang={props.lang} />

      <div className="dashboard-priority-grid">
        <article className={urgentAlert ? 'panel priority-alert urgent' : 'panel priority-alert'}>
          <div className="panel-head">
            <h2>{urgentAlert ? 'تنبيه عاجل' : 'حالة التنبيهات'}</h2>
            <SourceBadge lang={props.lang} source={pageSource} />
          </div>
          <p>{urgentAlert?.description || (activeAlerts ? (props.lang === 'fr' ? `${activeAlerts} alerte${activeAlerts === 1 ? '' : 's'} active${activeAlerts === 1 ? '' : 's'} ? v?rifier.` : `${activeAlerts} \u062a\u0646\u0628\u064a\u0647 \u0646\u0634\u0637 \u064a\u062d\u062a\u0627\u062c \u0625\u0644\u0649 \u0627\u0644\u0645\u0631\u0627\u062c\u0639\u0629.`) : props.lang === 'fr' ? 'Aucune alerte active pour le moment.' : '\u0644\u0627 \u062a\u0648\u062c\u062f \u062a\u0646\u0628\u064a\u0647\u0627\u062a \u0646\u0634\u0637\u0629 \u062d\u0627\u0644\u064a\u0627\u064b.')}</p>
          <button type="button" className="link-btn" onClick={() => navigate('/app/alerts')}>فتح مركز التنبيهات</button>
        </article>
        <article className="panel priority-devices">
          <div className="panel-head">
            <h2>حالة المعدات والأجهزة</h2>
            <SourceBadge lang={props.lang} source={pageSource} />
          </div>
          <strong>{offlineEquipment ? (props.lang === 'fr' ? `${offlineEquipment} hors ligne` : `${offlineEquipment} \u063a\u064a\u0631 \u0645\u062a\u0635\u0644`) : props.lang === 'fr' ? 'Tous les ?quipements sont connect?s' : '\u0643\u0644 \u0627\u0644\u0645\u0639\u062f\u0627\u062a \u0645\u062a\u0635\u0644\u0629'}</strong>
          <p>{props.lang === 'fr' ? `${props.equipment.length} ?quipements enregistr?s ? ${offlineEquipment} hors ligne` : `${props.equipment.length} \u0645\u0639\u062f\u0629 \u0645\u0633\u062c\u0644\u0629 ? ${offlineEquipment} \u063a\u064a\u0631 \u0645\u062a\u0635\u0644\u0629`}</p>
          <button type="button" className="link-btn" onClick={() => navigate('/app/equipment')}>فتح المعدات</button>
        </article>
      </div>

      <div className="kpi-grid">
        {cards.map(({ label, value, sub, icon: Icon, color, change }) => (
          <article className="kpi-card dashboard-kpi-card" key={label}>
            <div className={`kpi-icon ${color}`}>
              <Icon />
            </div>
            <div className="kpi-main">
              <div>
                <span>{label}</span>
                <strong>{value}</strong>
              </div>
              <small>{sub}</small>
            </div>
            <div className="kpi-card-meta">
              <em className={change.includes('+') ? 'bad' : ''}>{change}</em>
              <SourceBadge lang={props.lang} source={pageSource} />
            </div>
          </article>
        ))}
      </div>

      <div className="dashboard-grid">
        <article className="panel wide">
          <div className="panel-head consumption-chart-head">
            <div>
              <h3>اتجاه الاستهلاك خلال 7 أيام</h3>
              <p>{hasLiveReadings ? 'قراءات فعلية للمؤسسة' : props.dataSource === 'simulation' ? 'بيانات محاكاة مترابطة' : 'لا توجد قراءات محفوظة لهذا المورد بعد'}</p>
            </div>
            <SourceBadge lang={props.lang} source={pageSource} />
            <div className="legend">
              <span className="blue-dot" />
              الماء <span className="orange-dot" />
              الكهرباء
            </div>
          </div>
          {emptyChartDays > 0 && (
            <p className="chart-no-data" dir={props.lang === 'ar' ? 'rtl' : 'ltr'}>
              {props.lang === 'ar'
                ? `لا توجد قراءات لـ ${emptyChartDays} ${emptyChartDays === 1 ? 'يوم' : 'أيام'} من هذه الفترة.`
                : `No readings for ${emptyChartDays} ${emptyChartDays === 1 ? 'day' : 'days'} in this period.`}
            </p>
          )}
          <div className="consumption-chart-plot" dir="ltr">
          <ResponsiveContainer width="100%" height={300}>
            <LineChart data={chartData} margin={{ left: 8, right: 8 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="day" axisLine={false} tickLine={false} tickMargin={8} />
              <YAxis yAxisId="water" width={64} axisLine={false} tickLine={false} tickMargin={8} label={{ value: props.lang === 'ar' ? 'الماء (م³)' : 'Eau (m³)', angle: -90, position: 'insideLeft', style: { fontSize: 11, fill: '#71817e' } }} />
              <YAxis yAxisId="electric" orientation="right" width={64} axisLine={false} tickLine={false} tickMargin={8} label={{ value: props.lang === 'ar' ? 'الكهرباء (kWh)' : 'Électricité (kWh)', angle: 90, position: 'insideRight', style: { fontSize: 11, fill: '#71817e' } }} />
              <Tooltip />
              <Line yAxisId="water" type="monotone" dataKey="water" connectNulls={false} stroke="#0ea5e9" strokeWidth={3} dot={{ r: 3 }} activeDot={{ r: 5 }} />
              <Line yAxisId="electric" type="monotone" dataKey="electric" connectNulls={false} stroke="#f59e0b" strokeWidth={3} dot={{ r: 3 }} activeDot={{ r: 5 }} />
            </LineChart>
          </ResponsiveContainer>
          </div>
        </article>

        <article className="panel">
          <div className="panel-head">
            <div>
              <h3>توزيع الاستهلاك</h3>
              <p>{distributionResource === 'water' ? 'الماء · m³' : 'الكهرباء · kWh'} حسب المعدة</p>
            </div>
            <select
              className="distribution-select"
              aria-label="مورد الاستهلاك"
              value={distributionResource}
              onChange={event => setDistributionResource(event.target.value as 'water' | 'electric')}
            >
              <option value="water">الماء</option>
              <option value="electric">الكهرباء</option>
            </select>
            <SourceBadge lang={props.lang} source={pageSource} />
          </div>
          <div className="distribution-chart">
            {distribution.length ? (
              <>
                <ResponsiveContainer width="100%" height={220}>
                  <PieChart>
                    <Pie
                      data={distribution}
                      cx="50%"
                      cy="50%"
                      innerRadius={52}
                      outerRadius={82}
                      dataKey="value"
                      paddingAngle={3}
                      stroke="#fff"
                      strokeWidth={2}
                    >
                      {distribution.map((item, index) => (
                        <Cell key={item.name} fill={distributionColors[index % distributionColors.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(value: any) => String(Number(value).toFixed(1)) + '%'} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pie-legend" dir="rtl">
                  {distribution.map((item, index) => (
                    <span className="pie-legend-item" key={item.name}>
                      <i style={{ backgroundColor: distributionColors[index % distributionColors.length] }} />
                      <b>{item.name}</b>
                    </span>
                  ))}
                </div>
              </>
            ) : (
              <p className="empty-state">لا توجد قراءات محفوظة لهذا المورد بعد.</p>
            )}
          </div>
        </article>
      </div>

      <div className="bottom-grid">
        <article className="panel">
          <div className="panel-head">
            <h3>النشاط الأخير</h3>
            <SourceBadge lang={props.lang} source={pageSource} />
            <button type="button" className="link-btn" onClick={() => navigate('/app/alerts')}>
              عرض التنبيهات
            </button>
          </div>
          <div className="activity-list" dir="rtl">
            {alerts.slice(0, 3).map(alert => (
              <div className={`activity activity-${alert.severity === 'مرتفع' ? 'orange' : 'blue'}`} key={alert.id} dir="rtl">
                <span className={`activity-dot ${alert.severity === 'مرتفع' ? 'orange' : 'blue'}`} aria-hidden="true" />
                <div className="activity-copy">
                  <strong>
                    {alert.description ||
                      (alert.alert_type === 'water_leak' ? 'احتمال وجود تسرب للمياه' : 'تشغيل كهربائي غير طبيعي')}
                  </strong>
                  <small>
                    {new Date(alert.created_at).toLocaleString(props.lang === 'fr' ? 'fr-FR' : 'ar-MA', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}
                  </small>
                </div>
              </div>
            ))}
            {alerts.length === 0 && <p className="empty-state">لا يوجد نشاط مسجل بعد.</p>}
          </div>
        </article>

        <article className="panel">
          <div className="panel-head">
            <h3>تنبيهات مهمة</h3>
            <SourceBadge lang={props.lang} source={pageSource} />
            <span className="badge red">{activeAlerts} نشط</span>
          </div>
          <div className="alert-list">
            {alerts
              .filter(alert => alert.status !== 'resolved')
              .slice(0, 2)
              .map(alert => (
                <button type="button" key={alert.id} aria-label="عرض التنبيه" onClick={() => navigate('/app/alerts')}>
                  <div className={`alert-icon ${alert.severity === 'مرتفع' ? 'red' : 'orange'}`}>
                    <AlertTriangle />
                  </div>
                  <div>
                    <strong>
                      {alert.alert_type === 'water_leak'
                        ? 'احتمال وجود تسرب للمياه'
                        : 'تشغيل مضخة خارج أوقات التشغيل'}
                    </strong>
                    <small>
                      {alert.severity} ·{' '}
                      {new Date(alert.created_at).toLocaleTimeString(props.lang === 'fr' ? 'fr-FR' : 'ar-MA', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </small>
                  </div>
                  <ChevronLeft />
                </button>
              ))}
            {activeAlerts === 0 && <p className="empty-state">لا توجد تنبيهات نشطة حالياً.</p>}
          </div>
        </article>
      </div>
    </>
    </Localized>
  )
}
