import { useCallback, useEffect, useMemo, useState } from 'react'
import { Localized } from '../Localized'
import { Bell, CheckCheck } from 'lucide-react'
import { PageTitle } from '../components/PageTitle'
import { api, formatCasablancaDateTime } from '../lib/api'
import type { ShellProps } from '../types'

export function NotificationsPage(props: ShellProps) {
  const [rows, setRows] = useState<any[]>([])
  const [status, setStatus] = useState<'all' | 'unread' | 'read'>('all')
  const [type, setType] = useState('all')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [savingId, setSavingId] = useState<number | null>(null)

  const refresh = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setRows(await api('/notifications?limit=100&offset=0'))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'تعذر تحميل الإشعارات')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let alive = true
    api('/notifications?limit=100&offset=0')
      .then(rows => { if (alive) { setRows(rows); setError('') } })
      .catch(reason => { if (alive) setError(reason instanceof Error ? reason.message : 'تعذر تحميل الإشعارات') })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [])

  const types = useMemo(() => ['all', ...Array.from(new Set(rows.map(row => row.event_type)))], [rows])
  const visible = rows.filter(row =>
    (status === 'all' || (status === 'read' ? Boolean(row.read_at) : !row.read_at)) &&
    (type === 'all' || row.event_type === type)
  )

  const markRead = async (id: number) => {
    if (savingId !== null) return
    setSavingId(id)
    setError('')
    try {
      await api(`/notifications/${id}/read`, { method: 'PATCH' })
      await refresh()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'تعذر تحديث الإشعار')
    } finally {
      setSavingId(null)
    }
  }

  return (
    <Localized lang={props.lang}>
    <>
      <PageTitle
        title="مركز الإشعارات"
        subtitle="سجل رسائل النظام والتنبيهات والخدمات"
        action={<button type="button" className="btn outline" disabled={loading} onClick={() => void refresh()}>{loading ? 'جارٍ التحديث…' : 'تحديث'}</button>}
        lang={props.lang}
        source="application"
      />
      {error && <p className="service-message error" role="alert">{error}</p>}
      {error && !loading && <button type="button" className="btn outline" onClick={() => void refresh()}>إعادة المحاولة</button>}
      {loading && <p className="service-message" role="status">جارٍ تحميل الإشعارات…</p>}
      <div className="equipment-toolbar">
        <div className="filter-tabs">
          <button type="button" className={status === 'all' ? 'active' : ''} onClick={() => setStatus('all')}>الكل</button>
          <button type="button" className={status === 'unread' ? 'active' : ''} onClick={() => setStatus('unread')}>غير مقروء</button>
          <button type="button" className={status === 'read' ? 'active' : ''} onClick={() => setStatus('read')}>مقروء</button>
        </div>
        <select className="filter-btn" value={type} onChange={event => setType(event.target.value)}>
          {types.map(value => <option value={value} key={value}>{value === 'all' ? 'جميع الأنواع' : value}</option>)}
        </select>
      </div>
      <div className="service-request-list">
        {!loading && !error && visible.length === 0 ? (
          <article className="panel empty-state">لا توجد إشعارات مطابقة للترشيح.</article>
        ) : visible.map(row => (
          <article className="panel service-request-card" key={row.id}>
            <div className="request-main">
              <div className={row.read_at ? 'service-icon green' : 'service-icon blue'}><Bell /></div>
              <div>
                <div className="request-title">
                  <h3 translate="no">{row.title}</h3>
                  <span className="request-status">{row.read_at ? 'مقروء' : 'غير مقروء'}</span>
                </div>
                <p translate="no">{row.message}</p>
                <div className="request-meta"><span>{row.event_type}</span><time>{formatCasablancaDateTime(row.created_at, props.lang)}</time></div>
              </div>
            </div>
            {!row.read_at && <button type="button" className="btn outline" disabled={savingId !== null} onClick={() => void markRead(row.id)}>{savingId === row.id ? 'جارٍ الحفظ…' : <><CheckCheck size={16}/>تحديد كمقروء</>}</button>}
          </article>
        ))}
      </div>
    </>
    </Localized>
  )
}
