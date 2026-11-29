import { useCallback, useEffect, useState } from 'react'
import { Localized } from '../Localized'
import { PageTitle } from '../components/PageTitle'
import { SourceBadge } from '../components/SourceBadge'
import { api } from '../lib/api'
import type { Lang } from '../types'

type Dispute = {
  id: number
  category: string
  description: string
  city: string
  address: string
  phone: string
  dispute_reason: string
  completion_proof: string
  requester_name: string
  technician_name: string | null
  technician_phone: string | null
  updated_at: string
}

export function AdminServiceDisputesPage({ lang }: { lang: Lang }) {
  const [rows, setRows] = useState<Dispute[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [savingId, setSavingId] = useState<number | null>(null)

  const refresh = useCallback(async () => {
    try {
      setRows(await api('/services/requests?limit=100'))
      setError('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'تعذر تحميل النزاعات')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    api('/services/requests?limit=100')
      .then((data: Dispute[]) => { if (active) { setRows(data); setError('') } })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : 'تعذر تحميل النزاعات') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  const close = async (id: number, resolution: 'completed' | 'cancelled') => {
    setSavingId(id)
    setError('')
    try {
      await api(`/services/requests/${id}`, { method: 'PATCH', body: JSON.stringify({ action: 'close_dispute', resolution }) })
      await refresh()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'تعذر إغلاق النزاع')
    } finally {
      setSavingId(null)
    }
  }

  return (
    <Localized lang={lang}>
    <>
      <PageTitle title="نزاعات الخدمات" subtitle="راجع البلاغ وقرار كل طرف ثم أغلق النزاع" lang={lang} source="application" action={<button type="button" className="btn outline" onClick={() => { setLoading(true); void refresh() }} disabled={loading}>تحديث القائمة</button>} />
      {error && <p className="service-message error" role="alert">{error}</p>}
      {loading && <p className="service-message" role="status">جارٍ تحميل النزاعات…</p>}
      {!loading && rows.length === 0 && <article className="panel empty-state">لا توجد نزاعات مفتوحة.</article>}
      <div className="service-request-list">
        {rows.map(row => (
          <article className="panel service-request-card" key={row.id}>
            <div className="request-title">
              <h3>{lang === 'fr' ? `Litige #${row.id} · ${row.category === 'plumber' ? 'Plomberie' : 'Électricité'}` : `نزاع #${row.id} · ${row.category === 'plumber' ? 'سباكة' : 'كهرباء'}`}</h3>
              <SourceBadge lang={lang} source="application" />
            </div>
            <p translate="no"><bdi translate="no">{row.description}</bdi></p>
            <div className="request-meta">
              <span>{lang === 'fr' ? 'Client :' : 'العميل:'} <bdi translate="no">{row.requester_name}</bdi> · <bdi translate="no">{row.city}</bdi> · <bdi translate="no">{row.address}</bdi> · <bdi translate="no">{row.phone}</bdi></span>
              <span>{lang === 'fr' ? 'Professionnel :' : 'المهني:'} {row.technician_name || (lang === 'fr' ? 'Non défini' : 'غير محدد')}{row.technician_phone ? ` · ${row.technician_phone}` : ''}</span>
              <time>{new Date(row.updated_at).toLocaleString(lang === 'fr' ? 'fr-FR' : 'ar-MA', { timeZone: 'Africa/Casablanca', dateStyle: 'short', timeStyle: 'short' })}</time>
            </div>
            <p><strong>{lang === 'fr' ? 'Motif du litige :' : 'سبب النزاع:'}</strong> {row.dispute_reason || (lang === 'fr' ? 'Le client a demandé l’annulation d’un service accepté.' : 'طلب العميل إلغاء خدمة مقبولة.')}</p>
            {row.completion_proof && <p><strong>{lang === 'fr' ? 'Preuve d’achèvement :' : 'إثبات الإنجاز:'}</strong> <bdi translate="no">{row.completion_proof}</bdi></p>}
            <div className="request-actions">
              <button type="button" className="btn primary" disabled={savingId !== null} onClick={() => void close(row.id, 'completed')}>{savingId === row.id ? (lang === 'fr' ? 'Enregistrement…' : 'جارٍ الحفظ…') : (lang === 'fr' ? 'Clore comme service terminé' : 'إغلاق كخدمة مكتملة')}</button>
              <button type="button" className="btn outline" disabled={savingId !== null} onClick={() => void close(row.id, 'cancelled')}>{lang === 'fr' ? 'Annuler la demande' : 'إلغاء الطلب'}</button>
            </div>
          </article>
        ))}
      </div>
    </>
    </Localized>
  )
}
