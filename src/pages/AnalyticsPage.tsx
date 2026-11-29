import { useEffect, useState } from 'react'
import { Localized } from '../Localized'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Download, Printer } from 'lucide-react'
import { PageTitle } from '../components/PageTitle'
import { apiAll, casablancaDateKey, casablancaMidnightUtc, downloadCsv, shiftDateKey } from '../lib/api'
import type { ShellProps } from '../types'
import { SourceBadge } from '../components/SourceBadge'
import { ElectricityStatusNotice } from '../components/ElectricityStatusNotice'
import { translateText } from '../i18n'

export function AnalyticsPage(props: ShellProps) {
  const [readings, setReadings] = useState<any[]>([])
  const [readingsError, setReadingsError] = useState('')
  const [readingsLoading, setReadingsLoading] = useState(true)
  const [periodAlerts, setPeriodAlerts] = useState<any[]>([])
  const [alertsError, setAlertsError] = useState('')
  const [alertsLoading, setAlertsLoading] = useState(true)
  const [period, setPeriod] = useState<'day' | 'week' | 'month' | 'custom'>('week')
  const [today] = useState(() => casablancaDateKey(new Date()))
  const [startDate, setStartDate] = useState(() => shiftDateKey(casablancaDateKey(new Date()), -6))
  const [endDate, setEndDate] = useState(today)
  const periodStart = period === 'day' ? today : period === 'week' ? shiftDateKey(today, -6) : period === 'month' ? `${today.slice(0, 7)}-01` : startDate
  const periodEnd = period === 'custom' ? endDate : today

  useEffect(() => {
    const source = props.mode === 'normal' ? 'active' : 'simulation'
    let cancelled = false
    const load = async () => {
      setReadingsLoading(true)
      setReadings([])
      try {
        const from = casablancaMidnightUtc(periodStart)
        const before = casablancaMidnightUtc(shiftDateKey(periodEnd, 1))
        const collected: any[] = await apiAll(`/consumption?source=${source}&from=${encodeURIComponent(from)}&before=${encodeURIComponent(before)}`)
        if (!cancelled) {
          setReadings(collected)
          setReadingsError('')
        }
      } catch (reason) {
        if (!cancelled) setReadingsError(reason instanceof Error ? reason.message : 'تعذر تحميل بيانات التقرير')
      } finally {
        if (!cancelled) setReadingsLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [props.mode, periodStart, periodEnd])

  useEffect(() => {
    const source = props.mode === 'normal' ? 'active' : 'simulation'
    let cancelled = false
    const load = async () => {
      setAlertsLoading(true)
      setPeriodAlerts([])
      try {
        const from = casablancaMidnightUtc(periodStart)
        const before = casablancaMidnightUtc(shiftDateKey(periodEnd, 1))
        const rows = await apiAll(`/alerts?source=${source}&from=${encodeURIComponent(from)}&before=${encodeURIComponent(before)}`)
        if (!cancelled) {
          setPeriodAlerts(rows)
          setAlertsError('')
        }
      } catch (reason) {
        if (!cancelled) setAlertsError(reason instanceof Error ? reason.message : 'تعذر تحميل تنبيهات الفترة')
      } finally {
        if (!cancelled) setAlertsLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [props.mode, periodStart, periodEnd])

  const dailyTotals = new Map<string, { water: number; electric: number }>()
  for (const reading of readings) {
    const date = casablancaDateKey(new Date(reading.timestamp))
    if (date < periodStart || date > periodEnd) continue
    const day = dailyTotals.get(date) || { water: 0, electric: 0 }
    if (reading.resource_type === 'water') day.water += Number(reading.consumption_value) || 0
    if (reading.resource_type === 'electric') day.electric += Number(reading.consumption_value) || 0
    dailyTotals.set(date, day)
  }
  const waterTotal = [...dailyTotals.values()].reduce((sum, row) => sum + row.water, 0)
  const electricTotal = [...dailyTotals.values()].reduce((sum, row) => sum + row.electric, 0)
  const waterCost = waterTotal * props.waterTariff
  const electricCost = electricTotal * props.electricTariff
  const activeAlertLoss = periodAlerts.filter(row => row.status !== 'resolved').reduce((sum, row) => sum + (Number(row.estimated_loss) || 0), 0)
  const resolvedAlertLoss = periodAlerts.filter(row => row.status === 'resolved').reduce((sum, row) => sum + (Number(row.estimated_loss) || 0), 0)
  const currentLoss = props.mode === 'normal' ? activeAlertLoss : props.totalLoss
  const [startYear, startMonth, startDay] = periodStart.split('-').map(Number)
  const [endYear, endMonth, endDay] = periodEnd.split('-').map(Number)
  const periodDays = Math.max(1, Math.floor((Date.UTC(endYear, endMonth - 1, endDay) - Date.UTC(startYear, startMonth - 1, startDay)) / 86400000) + 1)
  const dailyLossEstimate = props.mode === 'normal' ? activeAlertLoss / periodDays : props.totalLoss
  const reportSource = props.mode === 'normal' ? props.dataSource : 'simulation'
  const periodName = translateText(period === 'day' ? 'اليوم' : period === 'week' ? 'آخر 7 أيام' : period === 'custom' ? 'مخصص' : 'من بداية الشهر', props.lang)
  const data = [{ name: periodName, water: waterCost, electric: electricCost }]

  const exportCsv = () => {
    downloadCsv('dlww-report.csv', [
      ['الفترة', 'الماء (m3)', 'الكهرباء (kWh)', `تكلفة الماء (${props.currency})`, `تكلفة الكهرباء (${props.currency})`, `خسائر التنبيهات النشطة (${props.currency})`, `قيمة التنبيهات المحلولة (${props.currency})`, 'مصدر البيانات'],
      [`${periodStart} إلى ${periodEnd}`, waterTotal.toFixed(2), electricTotal.toFixed(2), waterCost.toFixed(2), electricCost.toFixed(2), currentLoss.toFixed(2), resolvedAlertLoss.toFixed(2), props.mode === 'normal' ? props.dataSource : 'simulation'],
    ])
  }

  return (
    <Localized lang={props.lang}>
    <>
      <PageTitle
        title="التحليل المالي والتقارير"
        subtitle="ربط الاستهلاك بالخسائر والتوفير المحتمل"
        action={
          <div className="report-actions">
            <select
              value={period}
              onChange={e => setPeriod(e.target.value as 'day' | 'week' | 'month' | 'custom')}
            >
              <option value="day">تقرير يومي</option>
              <option value="week">تقرير أسبوعي</option>
              <option value="month">من بداية الشهر</option>
              <option value="custom">فترة مخصصة</option>
            </select>
            {period === 'custom' && (
              <>
                <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} />
                <input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} />
              </>
            )}
            <button className="btn primary" onClick={exportCsv} disabled={readingsLoading || alertsLoading || Boolean(readingsError || alertsError)}>
              <Download size={17} />
              تحميل CSV
            </button>
            <button className="btn outline" onClick={() => window.print()} disabled={readingsLoading || alertsLoading || Boolean(readingsError || alertsError)}>
              <Printer size={17} />
              PDF / طباعة
            </button>
          </div>
        }
        lang={props.lang}
        source={props.mode === 'normal' ? props.dataSource : 'simulation'}
      />

      <ElectricityStatusNotice lang={props.lang} />

      <div className="kpi-grid four">
        <article className="kpi-card report-kpi-card">
          <span>تكلفة المياه للفترة ({periodName})</span>
          <strong>
            {waterCost.toFixed(2)} {props.currency}
          </strong>
          <SourceBadge lang={props.lang} source={reportSource} />
        </article>
        <article className="kpi-card report-kpi-card">
          <span>تكلفة الكهرباء للفترة ({periodName})</span>
          <strong>
            {electricCost.toFixed(2)} {props.currency}
          </strong>
          <SourceBadge lang={props.lang} source={reportSource} />
        </article>
        <article className="kpi-card report-kpi-card">
          <span>خسائر التنبيهات النشطة للفترة</span>
          <strong>
            {currentLoss.toFixed(2)} {props.currency}
          </strong>
          <SourceBadge lang={props.lang} source={reportSource} />
        </article>
        <article className="kpi-card report-kpi-card">
          <span>قيمة التنبيهات المحلولة (تقديرية)</span>
          <strong>
            {resolvedAlertLoss.toFixed(2)} {props.currency}
          </strong>
          <SourceBadge lang={props.lang} source={reportSource} />
        </article>
      </div>

      {readingsLoading && <p className="service-message" role="status">جارٍ تحميل قراءات الفترة المحددة…</p>}
      {readingsError && <p className="service-message error" role="alert">{readingsError}</p>}
      {alertsLoading && <p className="service-message" role="status">جارٍ تحميل تنبيهات الفترة…</p>}
      {alertsError && <p className="service-message error" role="alert">{alertsError}</p>}

      <div className="dashboard-grid">
        <article className="panel">
          <div className="panel-head">
            <h3>تكلفة الماء والكهرباء للفترة · DH</h3>
            <SourceBadge lang={props.lang} source={props.mode === 'normal' ? props.dataSource : 'simulation'} />
          </div>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={data}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="name" />
              <YAxis />
              <Tooltip formatter={(value: any) => `${Number(value).toFixed(2)} DH`} />
              <Bar dataKey="water" name="الماء" fill="#0ea5e9" radius={[8, 8, 0, 0]} />
              <Bar dataKey="electric" name="الكهرباء" fill="#f59e0b" radius={[8, 8, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </article>

        <article className="panel financial-summary">
          <div className="panel-head"><h3>ملخص الخسائر والتوفير</h3><SourceBadge lang={props.lang} source={props.mode === 'normal' ? props.dataSource : 'simulation'} /></div>
          <div>
            <span>الخسائر الشهرية المقدرة على أساس الفترة</span>
            <strong>
            {(dailyLossEstimate * 30).toFixed(2)} {props.currency}
            </strong>
          </div>
          <div>
            <span>قيمة التنبيهات المحلولة (تقديرية)</span>
            <strong className="green-text">
              {resolvedAlertLoss.toFixed(2)} {props.currency}
            </strong>
          </div>
          <div>
            <span>الخسائر السنوية المقدرة على أساس الفترة</span>
            <strong>
              {(dailyLossEstimate * 365).toFixed(2)} {props.currency}
            </strong>
          </div>
        </article>
      </div>
    </>
    </Localized>
  )
}
