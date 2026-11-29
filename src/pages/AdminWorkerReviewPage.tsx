import { useCallback, useEffect, useState } from 'react'
import { Localized } from '../Localized'
import { PageTitle } from '../components/PageTitle'
import { translateText } from '../i18n'
import { api, formatCasablancaDateTime } from '../lib/api'
import type { Lang } from '../types'

export function AdminWorkerReviewPage({ lang }: { lang: Lang }) {
  const [workers, setWorkers] = useState<any[]>([])
  const [reports, setReports] = useState<any[]>([])
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState<number | null>(null)

  const refresh = useCallback(
    async () => {
      try {
        const [workerRows, reportRows] = await Promise.all([api('/services/admin/workers'), api('/services/admin/review-reports?limit=100')])
        setWorkers(workerRows)
        setReports(reportRows)
        setError('')
      } catch (reason) {
        setError(translateText(reason instanceof Error ? reason.message : 'تعذر تحميل ملفات المهنيين والبلاغات', lang))
      }
    },
    [lang],
  )

  useEffect(() => {
    let active = true
    Promise.all([api('/services/admin/workers'), api('/services/admin/review-reports?limit=100')])
      .then(([workerRows, reportRows]) => {
        if (active) { setWorkers(workerRows); setReports(reportRows); setError('') }
      })
      .catch(reason => {
        if (active) setError(translateText(reason instanceof Error ? reason.message : 'تعذر تحميل ملفات المهنيين والبلاغات', lang))
      })
    return () => { active = false }
  }, [lang])

  const setVerification = async (userId: number, status: 'verified' | 'unverified') => {
    setBusyId(userId)
    setError('')
    try {
      await api(`/services/admin/workers/${userId}/verification`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      })
      await refresh()
    } catch (reason) {
      setError(translateText(reason instanceof Error ? reason.message : 'تعذر تحديث حالة التحقق', lang))
    } finally {
      setBusyId(null)
    }
  }

  const moderateReport = async (reportId: number, status: 'dismissed' | 'hidden') => {
    setBusyId(reportId)
    setError('')
    try {
      await api(`/services/admin/review-reports/${reportId}`, { method: 'PATCH', body: JSON.stringify({ status }) })
      await refresh()
    } catch (reason) {
      setError(translateText(reason instanceof Error ? reason.message : 'تعذر مراجعة البلاغ', lang))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <Localized lang={lang}>
    <>
      <PageTitle
        title="مراجعة المهنيين"
        subtitle="راجع المعلومات خارج التطبيق قبل تأكيد الهوية، ولا ترفع أو تحفظ وثائق الهوية في WatFlow."
        action={
          <button type="button" className="btn outline" onClick={refresh}>
            تحديث القائمة
          </button>
        }
        lang={lang}
        source="application"
      />

      {error && (
        <p className="service-message error" role="alert">
          {error}
        </p>
      )}
      <p className="service-message verification-notice" role="note">
        لا تنفذ WatFlow تحققاً آلياً ولا تحفظ وثائق الهوية. لا تضغط «تأكيد الهوية» إلا بعد إتمام مراجعة موثوقة وفق سياسة
        المؤسسة.
      </p>

      <section className="admin-worker-list">
        <h2>بلاغات التقييمات</h2>
        {reports.length === 0 ? <article className="panel empty-state">لا توجد بلاغات تقييم مفتوحة.</article> : reports.map(report => (
          <article className="panel admin-worker-card" key={`report-${report.id}`}>
            <div className="request-title"><h3><bdi translate="no">{report.technician_name}</bdi> · {report.rating} / 5</h3><span><bdi translate="no">{report.reporter_name}</bdi></span></div>
            {report.comment && <p>التقييم: <bdi translate="no">{report.comment}</bdi></p>}
            <p>سبب البلاغ: <bdi translate="no">{report.reason}</bdi></p>
            <div className="request-actions">
              <button className="btn outline" disabled={busyId !== null} onClick={() => void moderateReport(report.id, 'dismissed')}>رفض البلاغ والإبقاء على التقييم</button>
              <button className="btn primary" disabled={busyId !== null} onClick={() => void moderateReport(report.id, 'hidden')}>إخفاء التقييم</button>
            </div>
          </article>
        ))}
      </section>

      <div className="admin-worker-list">
        {workers.length === 0 ? (
          <article className="panel empty-state">لا توجد ملفات مهنية لمراجعتها.</article>
        ) : (
          workers.map(worker => (
            <article className="panel admin-worker-card" key={worker.user_id}>
              <div>
                <div className="request-title">
                  <h2 translate="no"><bdi translate="no">{worker.display_name}</bdi></h2>
                  <span
                    className={`worker-verification${worker.verification_status === 'verified' ? ' verified' : ''}`}
                  >
                    {worker.verification_status === 'verified' ? 'موثق الهوية من WatFlow' : 'غير موثق الهوية'}
                  </span>
                </div>
                <p>
                  <bdi translate="no">{worker.account_name}</bdi> · <bdi translate="no">{worker.email}</bdi>
                </p>
                <div className="request-meta">
                  <span><bdi translate="no">{worker.city}</bdi></span>
                  <span>
                    {worker.specialties.map((item: string) => (item === 'plumber' ? 'سباكة' : 'كهرباء')).join('، ')}
                  </span>
                  <span><bdi translate="no">{worker.phone}</bdi></span>
                  <span>
                    {worker.review_count
                      ? `★ ${Number(worker.average_rating).toFixed(1)} / 5 (${worker.review_count})`
                      : 'لا توجد تقييمات بعد'}
                  </span>
                </div>
                {worker.bio && <p translate="no"><bdi translate="no">{worker.bio}</bdi></p>}
                {worker.verified_at && (
                  <small>آخر تحقق: {formatCasablancaDateTime(worker.verified_at, lang)}</small>
                )}
              </div>
              <button
                type="button"
                className={worker.verification_status === 'verified' ? 'btn outline' : 'btn primary'}
                disabled={busyId === worker.user_id}
                onClick={() =>
                  setVerification(worker.user_id, worker.verification_status === 'verified' ? 'unverified' : 'verified')
                }
              >
                {busyId === worker.user_id
                  ? 'جارٍ الحفظ...'
                  : worker.verification_status === 'verified'
                    ? 'إلغاء التوثيق'
                    : 'تأكيد الهوية'}
              </button>
            </article>
          ))
        )}
      </div>
    </>
    </Localized>
  )
}
