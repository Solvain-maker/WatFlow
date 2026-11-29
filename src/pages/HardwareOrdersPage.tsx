import { useCallback, useEffect, useState } from 'react'
import { Localized } from '../Localized'
import { Cpu, Search } from 'lucide-react'
import { PageTitle } from '../components/PageTitle'
import { ElectricityStatusNotice } from '../components/ElectricityStatusNotice'
import { translateText } from '../i18n'
import { api } from '../lib/api'
import type { ShellProps } from '../types'

const scopeLabel = (scope: string) =>
  scope === 'water'
    ? 'باقة مراقبة المياه'
    : scope === 'electric'
      ? 'باقة الكهرباء (مرحلة مخططة)'
      : 'باقة الماء والكهرباء (تكامل الكهرباء مخطط)'

const statusLabel = (status: string) =>
  status === 'pending'
    ? 'قيد المراجعة'
    : status === 'scheduled'
      ? 'تمت جدولة التركيب'
      : status === 'installed'
        ? 'تم التركيب'
        : 'ملغى'

export function HardwareOrdersPage(props: ShellProps) {
  const [orders, setOrders] = useState<any[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [statusFilter, setStatusFilter] = useState('all')
  const [cityQuery, setCityQuery] = useState('')
  const isAdmin = props.role === 'admin'

  const visibleOrders = orders.filter(order => {
    const matchesStatus = statusFilter === 'all' || order.status === statusFilter
    const q = cityQuery.trim().toLocaleLowerCase()
    const matchesQuery =
      !q ||
      String(order.city || '').toLocaleLowerCase().includes(q) ||
      String(order.business_name || '').toLocaleLowerCase().includes(q)
    return matchesStatus && matchesQuery
  })

  const refresh = useCallback(
    async () => {
      try {
        setOrders(await api('/hardware-orders'))
        setError('')
      } catch (reason) {
        setError(translateText(reason instanceof Error ? reason.message : 'تعذر تحميل طلبات تركيب الأجهزة', props.lang))
      } finally {
        setLoading(false)
      }
    },
    [props.lang],
  )

  useEffect(() => {
    let active = true
    api('/hardware-orders')
      .then((rows: any[]) => { if (active) { setOrders(rows); setError('') } })
      .catch(reason => { if (active) setError(translateText(reason instanceof Error ? reason.message : 'تعذر تحميل طلبات تركيب الأجهزة', props.lang)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [props.lang])

  const updateStatus = async (id: number, status: 'pending' | 'scheduled' | 'installed' | 'cancelled') => {
    setBusyId(id)
    setError('')
    try {
      await api(`/hardware-orders/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) })
      setLoading(true)
      await refresh()
    } catch (reason) {
      setError(translateText(reason instanceof Error ? reason.message : 'تعذر تحديث حالة الطلب', props.lang))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <Localized lang={props.lang}>
    <>
      <PageTitle
        title="طلبات تركيب الأجهزة"
        subtitle={
          isAdmin
            ? 'متابعة وجدولة طلبات تركيب حساسات الماء والكهرباء الواردة من الموقع.'
            : 'تابع طلبات تركيب أجهزة المراقبة التي أرسلتها لمؤسستك.'
        }
        action={
          <button type="button" className="btn outline" disabled={loading} onClick={() => { setLoading(true); void refresh() }}>
            {loading ? 'جارٍ التحديث…' : 'تحديث القائمة'}
          </button>
        }
        lang={props.lang}
        source="application"
      />

      <ElectricityStatusNotice lang={props.lang} />

      {error && (
        <div className="service-message error" role="alert">
          <p>{error}</p>
          {!loading && <button type="button" className="btn outline" onClick={() => { setLoading(true); void refresh() }}>إعادة المحاولة</button>}
        </div>
      )}
      {loading && <p className="service-message" role="status">جارٍ تحميل الطلبات…</p>}

      <div className="equipment-toolbar">
        <div className="search-box">
          <Search size={18} />
          <input
            value={cityQuery}
            onChange={e => setCityQuery(e.target.value)}
            placeholder="تصفية حسب المدينة أو المؤسسة..."
          />
        </div>
        <select className="filter-btn" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
          <option value="all">جميع الحالات</option>
          <option value="pending">قيد المراجعة</option>
          <option value="scheduled">تمت جدولة التركيب</option>
          <option value="installed">تم التركيب</option>
          <option value="cancelled">ملغى</option>
        </select>
      </div>

      <div className="service-request-list">
        {!loading && !error && visibleOrders.length === 0 ? (
          <article className="panel empty-state">لا توجد طلبات تركيب أجهزة مسجلة بعد.</article>
        ) : (
          visibleOrders.map(order => (
            <article className="panel service-request-card" key={order.id}>
              <div className="request-main">
                <div className="service-icon green">
                  <Cpu />
                </div>
                <div>
                  <div className="request-title">
                    <h3>
                      <bdi translate="no">{order.business_name}</bdi> — {scopeLabel(order.resource_scope)}
                    </h3>
                    <span className={`request-status ${order.status}`}>{statusLabel(order.status)}</span>
                    <span className="urgency">{order.unit_count} نقاط قياس</span>
                  </div>
                  {order.notes && <p translate="no"><bdi translate="no">{order.notes}</bdi></p>}
                  <div className="request-meta">
                    <span>المسؤول: <bdi translate="no">{order.contact_name}</bdi></span>
                    <span><bdi translate="no">{order.business_type}</bdi></span>
                    <span>
                      <bdi translate="no">{order.city}</bdi> · <bdi translate="no">{order.address}</bdi>
                    </span>
                    <span><bdi translate="no">{order.phone}</bdi></span>
                    {order.email && <span><bdi translate="no">{order.email}</bdi></span>}
                    <time>
                      {new Date(order.created_at).toLocaleString(props.lang === 'fr' ? 'fr-FR' : 'ar-MA', {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      })}
                    </time>
                  </div>
                </div>
              </div>
              <div className="request-actions">
                {isAdmin && order.status === 'pending' && (
                  <button
                    type="button"
                    className="btn primary"
                    disabled={busyId === order.id}
                    onClick={() => updateStatus(order.id, 'scheduled')}
                  >
                    جدولة التركيب
                  </button>
                )}
                {isAdmin && order.status === 'scheduled' && (
                  <button
                    type="button"
                    className="btn primary"
                    disabled={busyId === order.id}
                    onClick={() => updateStatus(order.id, 'installed')}
                  >
                    تأكيد التركيب
                  </button>
                )}
                {((isAdmin && ['pending', 'scheduled'].includes(order.status)) ||
                  (!isAdmin && order.status === 'pending')) && (
                  <button
                    type="button"
                    className="btn outline"
                    disabled={busyId === order.id}
                    onClick={() => updateStatus(order.id, 'cancelled')}
                  >
                    إلغاء الطلب
                  </button>
                )}
              </div>
            </article>
          ))
        )}
      </div>
    </>
    </Localized>
  )
}
