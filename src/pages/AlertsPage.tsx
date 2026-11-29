import { useCallback, useEffect, useState } from 'react'
import { Localized } from '../Localized'
import { AlertTriangle } from 'lucide-react'
import { PageTitle } from '../components/PageTitle'
import { translateText } from '../i18n'
import { api, formatCasablancaDateTime } from '../lib/api'
import type { ShellProps } from '../types'
import { SourceBadge } from '../components/SourceBadge'

export function AlertsPage(props: ShellProps) {
  const [filter, setFilter] = useState('all')
  const [alerts, setAlerts] = useState<any[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [updatingId, setUpdatingId] = useState<number | null>(null)

  const refresh = useCallback(
    async () => {
      try {
        const rows: any[] = await api('/alerts?source=active')
        setError('')
        setAlerts(rows.map(row => ({
          id: row.id,
          title: row.alert_type === 'water_leak' ? 'مؤشر استهلاك ماء غير معتاد' : 'مؤشر استهلاك كهربائي غير معتاد',
          desc: row.description,
          equipment: row.equipment_name || 'معدات المؤسسة',
          severity: row.severity,
          loss: Number(row.estimated_loss) || 0,
          time: formatCasablancaDateTime(row.created_at, props.lang),
          type: row.alert_type === 'water_leak' ? 'water' : 'electric',
          status: row.status,
          simulation_flag: Number(row.simulation_flag),
        })))
      } catch (reason) {
        setError(translateText(reason instanceof Error ? reason.message : 'تعذر تحميل التنبيهات', props.lang))
      } finally {
        setLoading(false)
      }
    },
    [props.lang],
  )

  useEffect(() => {
    let active = true
    api('/alerts?source=active')
      .then((rows: any[]) => {
        if (!active) return
        setError('')
        setAlerts(rows.map(row => ({
          id: row.id,
          title: row.alert_type === 'water_leak' ? 'مؤشر استهلاك ماء غير معتاد' : 'مؤشر استهلاك كهربائي غير معتاد',
          desc: row.description,
          equipment: row.equipment_name || 'معدات المؤسسة',
          severity: row.severity,
          loss: Number(row.estimated_loss) || 0,
          time: formatCasablancaDateTime(row.created_at, props.lang),
          type: row.alert_type === 'water_leak' ? 'water' : 'electric',
          status: row.status,
          simulation_flag: Number(row.simulation_flag),
        })))
      })
      .catch(reason => { if (active) setError(translateText(reason instanceof Error ? reason.message : 'تعذر تحميل التنبيهات', props.lang)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [props.lang])

  const visible = alerts.filter(a => filter === 'all' || a.type === filter)
  const update = async (a: any) => {
    const status = a.status === 'resolved' ? 'active' : 'resolved'
    setUpdatingId(a.id)
    try {
      setError('')
      await api(`/alerts/${a.id}`, { method: 'PATCH', body: JSON.stringify({ status }) })
      window.dispatchEvent(new Event('dlww-alerts-updated'))
      setLoading(true)
      await refresh()
    } catch (reason) {
      setError(translateText(reason instanceof Error ? reason.message : 'تعذر تحديث التنبيه', props.lang))
    } finally {
      setUpdatingId(null)
    }
  }

  return (
    <Localized lang={props.lang}>
    <>
      <PageTitle
        title="مركز التنبيهات"
        subtitle="سجل التنبيهات والاستهلاك غير الطبيعي"
        lang={props.lang}
        source={alerts.length ? (Number(alerts[0].simulation_flag) === 1 ? 'simulation' : 'live') : 'empty'}
        action={
          <button type="button" className="btn outline" disabled={loading} onClick={() => { setLoading(true); void refresh() }}>
            {loading ? 'جارٍ التحديث…' : 'تحديث السجل'}
          </button>
        }
      />
      {error && (
        <div className="service-message error" role="alert">
          <p>{error}</p>
          {!loading && <button type="button" className="btn outline" onClick={() => { setLoading(true); void refresh() }}>إعادة المحاولة</button>}
        </div>
      )}
      {loading && <p className="service-message" role="status">جارٍ تحميل التنبيهات…</p>}
      <div className="filter-tabs">
        <button type="button" className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')}>
          الكل <span>{alerts.length}</span>
        </button>
        <button type="button" className={filter === 'water' ? 'active' : ''} onClick={() => setFilter('water')}>
          المياه
        </button>
        <button type="button" className={filter === 'electric' ? 'active' : ''} onClick={() => setFilter('electric')}>
          الكهرباء
        </button>
      </div>
      <div className="alerts-page">
        {!loading && !error && visible.length === 0 ? (
          <article className="panel empty-state">لا توجد تنبيهات مسجلة حالياً.</article>
        ) : (
          visible.map(a => (
            <article className={a.status === 'resolved' ? 'alert-card resolved' : 'alert-card'} key={a.id}>
              <div className={`severity ${a.severity === 'مرتفع' ? 'red' : a.severity === 'متوسط' ? 'orange' : 'blue'}`}>
                <AlertTriangle />
              </div>
              <div className="alert-content">
                <div className="alert-title">
                  <h3><bdi translate="no">{a.title}</bdi></h3>
                  <span>{a.severity}</span>
                    <SourceBadge lang={props.lang} source={a.simulation_flag === 1 ? 'simulation' : 'live'} />
                </div>
                  <p translate="no">{a.desc}</p>
                <div className="alert-meta">
                  <b>{a.equipment}</b>
                  <span>{a.time}</span>
                  <span>
                    الخسارة: {a.loss.toFixed(2)} {props.currency}
                  </span>
                </div>
              </div>
              <button type="button" className="btn outline" disabled={updatingId !== null} onClick={() => void update(a)}>
                {updatingId === a.id ? 'جارٍ الحفظ...' : a.status === 'resolved' ? 'إعادة الفتح' : 'تمت المعالجة'}
              </button>
            </article>
          ))
        )}
      </div>
    </>
    </Localized>
  )
}
