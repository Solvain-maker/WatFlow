import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Localized } from '../Localized'
import { BriefcaseBusiness, ClipboardList, Wrench, Zap } from 'lucide-react'
import { PageTitle } from '../components/PageTitle'
import { translateText } from '../i18n'
import { api } from '../lib/api'
import type { ShellProps } from '../types'

export function ClientServicePage(props: ShellProps) {
  const [requests, setRequests] = useState<any[]>([])
  const [workers, setWorkers] = useState<any[]>([])
  const [blockedWorkers, setBlockedWorkers] = useState<any[]>([])
  const [category, setCategory] = useState<'plumber' | 'electrician'>('plumber')
  const [cityFilter, setCityFilter] = useState('')
  const [selectedWorkerId, setSelectedWorkerId] = useState<number | null>(null)
  const [reassignRequestId, setReassignRequestId] = useState<number | null>(null)
  const [reviewRequestId, setReviewRequestId] = useState<number | null>(null)
  const [reviewRating, setReviewRating] = useState(5)
  const [reviewComment, setReviewComment] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState(false)

  const refresh = useCallback(
    () =>
      api('/services/requests')
        .then(setRequests)
        .catch(reason =>
          setError(translateText(reason instanceof Error ? reason.message : 'تعذر تحميل طلبات الخدمات', props.lang)),
        ),
    [props.lang],
  )

  const refreshWorkers = useCallback(
    () =>
      api('/services/workers')
        .then(setWorkers)
        .catch(reason =>
          setError(translateText(reason instanceof Error ? reason.message : 'تعذر تحميل دليل المهنيين', props.lang)),
        ),
    [props.lang],
  )

  const refreshBlocks = useCallback(
    () => api('/services/blocks').then(setBlockedWorkers).catch(reason =>
      setError(translateText(reason instanceof Error ? reason.message : 'تعذر تحميل قائمة الحظر', props.lang)),
    ),
    [props.lang],
  )

  useEffect(() => {
    refresh()
    refreshWorkers()
    refreshBlocks()
  }, [refresh, refreshWorkers, refreshBlocks])

  const blockWorker = async (worker: any) => {
    const reason = window.prompt(props.lang === 'fr' ? 'Motif du blocage (facultatif) :' : 'سبب الحظر (اختياري):')
    if (reason === null) return
    setSaving(true)
    setError('')
    try {
      await api(`/services/workers/${worker.user_id}/block`, { method: 'POST', body: JSON.stringify({ reason }) })
      setSelectedWorkerId(null)
      setNotice(props.lang === 'fr' ? 'Professionnel bloqué.' : 'تم حظر المهني.')
      await Promise.all([refreshWorkers(), refreshBlocks()])
    } catch (failure) {
      setError(translateText(failure instanceof Error ? failure.message : 'تعذر حظر المهني', props.lang))
    } finally { setSaving(false) }
  }

  const unblockWorker = async (workerId: number) => {
    setSaving(true)
    setError('')
    try {
      await api(`/services/workers/${workerId}/block`, { method: 'DELETE' })
      setNotice(props.lang === 'fr' ? 'Professionnel débloqué.' : 'تم إلغاء حظر المهني.')
      await Promise.all([refreshWorkers(), refreshBlocks()])
    } catch (failure) {
      setError(translateText(failure instanceof Error ? failure.message : 'تعذر إلغاء الحظر', props.lang))
    } finally { setSaving(false) }
  }

  const reportReview = async (reviewId: number) => {
    const reason = window.prompt(props.lang === 'fr' ? 'Motif du signalement (10 caractères minimum) :' : 'سبب الإبلاغ (10 أحرف على الأقل):')?.trim()
    if (!reason || reason.length < 10) {
      setError(props.lang === 'fr' ? 'Le motif doit contenir au moins 10 caractères.' : 'يجب أن يتكون السبب من 10 أحرف على الأقل.')
      return
    }
    setSaving(true)
    setError('')
    try {
      await api(`/services/reviews/${reviewId}/report`, { method: 'POST', body: JSON.stringify({ reason }) })
      setNotice(props.lang === 'fr' ? 'Signalement envoyé pour examen.' : 'تم إرسال البلاغ للمراجعة.')
    } catch (failure) {
      setError(translateText(failure instanceof Error ? failure.message : 'تعذر إرسال البلاغ', props.lang))
    } finally { setSaving(false) }
  }

  const visibleWorkers = workers.filter(
    worker =>
      worker.specialties.includes(category) &&
      (!cityFilter.trim() || worker.city.toLocaleLowerCase().includes(cityFilter.trim().toLocaleLowerCase())),
  )
  const selectedWorker = visibleWorkers.find(worker => worker.user_id === selectedWorkerId)

  const chooseWorker = async (worker: any) => {
    setError('')
    setNotice('')
    if (reassignRequestId) {
      setSaving(true)
      try {
        await api(`/services/requests/${reassignRequestId}`, {
          method: 'PATCH',
          body: JSON.stringify({ action: 'choose_worker', technician_id: worker.user_id }),
        })
        setNotice('تم إرسال الطلب إلى المهني الذي اخترته.')
        setReassignRequestId(null)
        await refresh()
      } catch (reason) {
        setError(translateText(reason instanceof Error ? reason.message : 'تعذر تغيير المهني المختار', props.lang))
      } finally {
        setSaving(false)
      }
      return
    }
    setSelectedWorkerId(worker.user_id)
    setCityFilter(worker.city)
  }

  const submitRequest = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!selectedWorker) {
      setError('اختر مهنياً مناسباً قبل إرسال الطلب.')
      return
    }
    setSaving(true)
    setError('')
    setNotice('')
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    try {
      await api('/services/requests', {
        method: 'POST',
        body: JSON.stringify({
          technician_id: selectedWorker.user_id,
          category,
          description: form.get('description'),
          city: selectedWorker.city,
          address: form.get('address'),
          phone: form.get('phone'),
          urgency: form.get('urgency'),
        }),
      })
      formElement.reset()
      setNotice('تم إرسال الطلب إلى المهني الذي اخترته، وبانتظار رده.')
      setSelectedWorkerId(null)
      setCityFilter('')
      await refresh()
    } catch (reason) {
      setError(translateText(reason instanceof Error ? reason.message : 'تعذر إرسال الطلب', props.lang))
    } finally {
      setSaving(false)
    }
  }

  const updateRequest = async (id: number, action: 'accept' | 'complete' | 'cancel' | 'confirm_completion' | 'dispute') => {
    const disputeReason = action === 'dispute' ? window.prompt(props.lang === 'fr' ? 'Expliquez le motif du litige (10 caractères minimum) :' : 'اكتب سبب النزاع (10 أحرف على الأقل):')?.trim() : undefined
    if (action === 'dispute' && (!disputeReason || disputeReason.length < 10)) {
      setError(props.lang === 'fr' ? 'Un motif de litige d’au moins 10 caractères est requis.' : 'اكتب سبب النزاع بوضوح (10 أحرف على الأقل).')
      return
    }
    setSaving(true)
    setError('')
    setNotice('')
    try {
      await api(`/services/requests/${id}`, { method: 'PATCH', body: JSON.stringify({ action, ...(disputeReason ? { dispute_reason: disputeReason } : {}) }) })
      setNotice(
        action === 'accept'
          ? 'تم إسناد المهمة إليك.'
          : action === 'complete'
            ? 'تم تسجيل إنجاز المهمة.'
            : action === 'confirm_completion'
              ? 'أكدت اكتمال الخدمة.'
              : action === 'dispute'
                ? 'تم إرسال النزاع للمراجعة.'
              : 'تم إلغاء الطلب.',
      )
      await refresh()
    } catch (reason) {
      setError(translateText(reason instanceof Error ? reason.message : 'تعذر تحديث الطلب', props.lang))
    } finally {
      setSaving(false)
    }
  }

  const submitReview = async (requestId: number) => {
    setSaving(true)
    setError('')
    setNotice('')
    try {
      await api(`/services/requests/${requestId}/review`, {
        method: 'POST',
        body: JSON.stringify({ rating: reviewRating, comment: reviewComment }),
      })
      setReviewRequestId(null)
      setReviewComment('')
      setNotice('شكراً لك، تم نشر تقييمك.')
      await refresh()
      await refreshWorkers()
    } catch (reason) {
      setError(translateText(reason instanceof Error ? reason.message : 'تعذر حفظ التقييم', props.lang))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Localized lang={props.lang}>
    <>
      <PageTitle
        title="اطلب عاملاً مهنياً"
        subtitle="تعرّف على السباكين والكهربائيين، اقرأ تقييمات العملاء، ثم اختر من يناسبك."
        action={<span className="simulation-chip">سباكة · كهرباء</span>}
        lang={props.lang}
        source="application"
      />

      {error && (
        <p className="service-message error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="service-message success" role="status">
          {notice}
        </p>
      )}
      <p className="service-message verification-notice" role="note">
        تنبيه: ملفات المهنيين غير موثقة الهوية حالياً من WatFlow. اقرأ الملف والتقييمات وتحقق من الهوية والخبرة قبل
        الاتفاق على الخدمة.
      </p>

      <div className="client-services">
        <section className="panel worker-directory">
          <div className="service-heading">
            <div className="service-icon green">
              <BriefcaseBusiness />
            </div>
            <div>
              <h2>دليل المهنيين</h2>
              <p>اختر حسب نوع الخدمة والمدينة، وقارن الملف والتقييمات قبل إرسال طلبك.</p>
              {reassignRequestId && (
                <button
                  type="button"
                  className="btn outline directory-cancel"
                  onClick={() => setReassignRequestId(null)}
                >
                  العودة دون تغيير المهني
                </button>
              )}
            </div>
          </div>

          <div className="worker-filter-bar">
            <label>
              نوع الخدمة
              <select
                value={category}
                onChange={event => {
                  setCategory(event.target.value as 'plumber' | 'electrician')
                  setSelectedWorkerId(null)
                }}
              >
                <option value="plumber">سباكة</option>
                <option value="electrician">كهرباء</option>
              </select>
            </label>
            <label>
              المدينة
              <input
                value={cityFilter}
                onChange={event => {
                  setCityFilter(event.target.value)
                  setSelectedWorkerId(null)
                }}
                placeholder="اكتب المدينة"
              />
            </label>
          </div>

          <div className="worker-directory-grid">
            {visibleWorkers.length === 0 ? (
              <article className="empty-worker-state">لا يوجد مهنيون مسجلون بهذا التخصص والمدينة حالياً.</article>
            ) : (
              visibleWorkers.map(worker => (
                <article
                  className={`worker-card${selectedWorkerId === worker.user_id ? ' selected' : ''}`}
                  key={worker.user_id}
                >
                  <div className="worker-card-head">
                    <div className="worker-avatar">
                      <BriefcaseBusiness size={19} />
                    </div>
                    <div>
                      <h3 translate="no"><bdi translate="no">{worker.display_name}</bdi></h3>
                      <p>
                        <bdi translate="no">{worker.city}</bdi> ·{' '}
                        {worker.specialties.map((item: string) => (item === 'plumber' ? 'سباكة' : 'كهرباء')).join('، ')}
                      </p>
                      <span
                        className={`worker-verification${worker.verification_status === 'verified' ? ' verified' : ''}`}
                      >
                        {worker.verification_status === 'verified' ? 'موثق الهوية من WatFlow' : 'غير موثق الهوية'}
                      </span>
                    </div>
                  </div>
                  <p className="worker-bio" translate={worker.bio ? 'no' : undefined}>{worker.bio || 'لم يضف المهني نبذة بعد.'}</p>
                  <div className="worker-rating">
                    <span aria-label={`${Number(worker.average_rating).toFixed(1)} من 5`}>
                      {worker.review_count ? `★ ${Number(worker.average_rating).toFixed(1)} / 5` : 'لا توجد تقييمات بعد'}
                    </span>
                    <small>
                      ({worker.review_count} <span>تقييم</span>)
                    </small>
                  </div>
                  {worker.reviews?.length > 0 && (
                    <div className="worker-reviews">
                      {worker.reviews.slice(0, 3).map((review: any) => (
                        <blockquote key={`${worker.user_id}-${review.created_at}`}>
                          <strong>{'★'.repeat(review.rating)}</strong>
                          {review.comment && <span translate="no"><bdi translate="no">{review.comment}</bdi></span>}
                          <small translate="no"><bdi translate="no">{review.reviewer_name}</bdi></small>
                          {review.id && <button type="button" className="btn outline" disabled={saving} onClick={() => void reportReview(review.id)}>{props.lang === 'fr' ? 'Signaler' : 'الإبلاغ عن التقييم'}</button>}
                        </blockquote>
                      ))}
                    </div>
                  )}
                  <button
                    type="button"
                    className={selectedWorkerId === worker.user_id ? 'btn primary' : 'btn outline'}
                    disabled={saving}
                    onClick={() => chooseWorker(worker)}
                  >
                    {reassignRequestId
                      ? saving
                        ? 'جارٍ التحديث...'
                        : 'اختيار هذا المهني'
                      : selectedWorkerId === worker.user_id
                        ? 'تم الاختيار'
                        : 'اختر هذا المهني'}
                  </button>
                  {!reassignRequestId && <button type="button" className="btn outline" disabled={saving} onClick={() => void blockWorker(worker)}>{props.lang === 'fr' ? 'Bloquer' : 'حظر المهني'}</button>}
                </article>
              ))
            )}
          </div>
        </section>

        {blockedWorkers.length > 0 && <section className="panel service-requests-section">
          <h2>{props.lang === 'fr' ? 'Professionnels bloqués' : 'المهنيون المحظورون'}</h2>
          {blockedWorkers.map(worker => <div className="request-meta" key={worker.user_id}><span><bdi translate="no">{worker.display_name}</bdi> · <bdi translate="no">{worker.city}</bdi>{worker.reason ? <> · <bdi translate="no">{worker.reason}</bdi></> : ''}</span><button type="button" className="btn outline" disabled={saving} onClick={() => void unblockWorker(worker.user_id)}>{props.lang === 'fr' ? 'Débloquer' : 'إلغاء الحظر'}</button></div>)}
        </section>}

        {selectedWorker && !reassignRequestId && (
          <section className="panel client-order-panel">
            <div className="service-heading">
              <div className="service-icon blue">
                <ClipboardList />
              </div>
              <div>
                <h2>أكمل طلبك إلى <bdi translate="no">{selectedWorker.display_name}</bdi></h2>
                <p>
                  <bdi translate="no">{selectedWorker.city}</bdi> · {category === 'plumber' ? 'سباكة' : 'كهرباء'}
                </p>
              </div>
            </div>
            <form className="service-form" onSubmit={submitRequest}>
              <label>
                درجة الاستعجال
                <select name="urgency" defaultValue="standard">
                  <option value="standard">عادي</option>
                  <option value="urgent">مستعجل</option>
                </select>
              </label>
              <label className="service-wide">
                وصف المشكلة
                <textarea
                  name="description"
                  minLength={10}
                  maxLength={1200}
                  required
                  placeholder="مثال: يوجد تسرب عند صمام الخزان..."
                />
              </label>
              <label>
                العنوان أو الموقع
                <input name="address" maxLength={240} required placeholder="المدينة، الحي، الموقع" />
              </label>
              <label>
                رقم الهاتف
                <input name="phone" type="tel" pattern="[+0-9()\s-]{8,20}" required placeholder="+212 6..." />
              </label>
              <p className="service-privacy service-wide">
                يصل الطلب إلى المهني الذي اخترته فقط. لا يظهر رقمك أو عنوانك الدقيق إلا بعد قبوله للطلب.
              </p>
              <button type="submit" className="btn primary service-wide" disabled={saving}>
                <Wrench size={17} />
                {saving ? 'جارٍ الإرسال...' : 'إرسال الطلب إلى المهني المختار'}
              </button>
            </form>
          </section>
        )}
      </div>

      <section className="service-requests-section">
        <div className="section-title-row">
          <div>
            <h2>طلباتي</h2>
            <p>تابع حالة الطلبات التي أرسلتها وألغِ الطلب المفتوح عند الحاجة.</p>
          </div>
          <button type="button" className="btn outline" onClick={() => refresh()}>
            تحديث الطلبات
          </button>
        </div>

        <div className="service-request-list">
          {requests.length === 0 ? (
            <article className="panel empty-state">لا توجد طلبات خدمات بعد.</article>
          ) : (
            requests.map(request => (
              <article className="panel service-request-card" key={request.id}>
                <div className="request-main">
                  <div className={`service-icon ${request.category === 'plumber' ? 'blue' : 'orange'}`}>
                    {request.category === 'plumber' ? <Wrench /> : <Zap />}
                  </div>
                  <div>
                    <div className="request-title">
                      <h3>{request.category === 'plumber' ? 'طلب سباكة' : 'طلب كهرباء'}</h3>
                      <span className={`request-status ${request.status}`}>
                        {request.status === 'pending'
                          ? 'بانتظار رد المهني'
                          : request.status === 'open'
                            ? 'اختر مهنيّاً'
                            : request.status === 'assigned'
                              ? 'قيد التنفيذ'
                              : request.status === 'completed'
                                ? 'مكتمل'
                                : request.status === 'disputed'
                                  ? 'متنازع عليه'
                                  : 'ملغى'}
                      </span>
                      <span className={request.urgency === 'urgent' ? 'urgency urgent' : 'urgency'}>
                        {request.urgency === 'urgent' ? 'مستعجل' : 'عادي'}
                      </span>
                    </div>
                    <p translate="no"><bdi translate="no">{request.description}</bdi></p>
                    {request.completion_proof && <p className="completion-proof">إثبات الإنجاز: <bdi translate="no">{request.completion_proof}</bdi></p>}
                    {request.status === 'disputed' && <p className="service-message" role="status">النزاع قيد المراجعة الإدارية: <bdi translate="no">{request.dispute_reason}</bdi></p>}
                    <div className="request-meta">
                      <span>
                        <bdi translate="no">{request.city}</bdi> · <bdi translate="no">{request.address}</bdi>
                      </span>
                      <time>
                        {new Date(request.created_at).toLocaleString(props.lang === 'fr' ? 'fr-FR' : 'ar-MA', {
                          dateStyle: 'short',
                          timeStyle: 'short',
                        })}
                      </time>
                    </div>
                    {request.technician_name && (
                      <small>
                        المهني المختار: <bdi translate="no">{request.technician_name}</bdi>
                        {request.technician_review_count
                          ? ` · ★ ${Number(request.technician_rating).toFixed(1)} / 5 (${request.technician_review_count})`
                          : ''}
                        {request.technician_phone ? ` · ${request.technician_phone}` : ''}
                      </small>
                    )}
                    {request.status === 'completed' && request.client_rating && (
                      <p className="client-rating-record">
                        تقييمك: {'★'.repeat(request.client_rating)} <bdi translate="no">{request.client_review}</bdi>
                      </p>
                    )}
                    {request.status === 'completed' && (request.client_confirmed_at ? (
                      <p className="service-message success" role="status">أكدت اكتمال الخدمة.</p>
                    ) : (
                      <button type="button" className="btn outline" disabled={saving} onClick={() => void updateRequest(request.id, 'confirm_completion')}>
                        تأكيد اكتمال الخدمة
                      </button>
                    ))}
                    {request.status === 'completed' && !request.client_rating && (
                      <button
                        type="button"
                        className="btn outline review-open"
                        onClick={() => {
                          setReviewRequestId(reviewRequestId === request.id ? null : request.id)
                          setReviewRating(5)
                        }}
                      >
                        قيّم المهني
                      </button>
                    )}
                    {reviewRequestId === request.id && (
                      <form
                        className="review-form"
                        onSubmit={event => {
                          event.preventDefault()
                          void submitReview(request.id)
                        }}
                      >
                        <label>
                          تقييمك من 1 إلى 5
                          <select value={reviewRating} onChange={event => setReviewRating(Number(event.target.value))}>
                            <option value={5}>★★★★★ (5)</option>
                            <option value={4}>★★★★☆ (4)</option>
                            <option value={3}>★★★☆☆ (3)</option>
                            <option value={2}>★★☆☆☆ (2)</option>
                            <option value={1}>★☆☆☆☆ (1)</option>
                          </select>
                        </label>
                        <label>
                          رأيك
                          <textarea
                            value={reviewComment}
                            onChange={event => setReviewComment(event.target.value)}
                            maxLength={1000}
                            placeholder="اكتب رأيك عن الخدمة"
                          />
                        </label>
                        <button type="submit" className="btn primary" disabled={saving}>
                          إرسال التقييم
                        </button>
                      </form>
                    )}
                  </div>
                </div>
                <div className="request-actions">
                  {request.status === 'open' && (
                    <button
                      type="button"
                      className="btn primary"
                      onClick={() => {
                        setReassignRequestId(request.id)
                        setSelectedWorkerId(null)
                        setCityFilter(request.city)
                        setCategory(request.category)
                        window.scrollTo({ top: 0, behavior: 'smooth' })
                      }}
                    >
                      اختر مهنياً آخر
                    </button>
                  )}
                  {['pending', 'open', 'assigned'].includes(request.status) && (
                    <button
                      type="button"
                      className="btn outline"
                      disabled={saving}
                      onClick={() => updateRequest(request.id, 'cancel')}
                    >
                      {request.status === 'assigned' ? 'طلب إلغاء الخدمة / فتح نزاع' : 'إلغاء الطلب'}
                    </button>
                  )}
                  {request.status === 'completed' && (
                    <button type="button" className="btn outline" disabled={saving} onClick={() => void updateRequest(request.id, 'dispute')}>
                      فتح نزاع حول الخدمة
                    </button>
                  )}
                </div>
              </article>
            ))
          )}
        </div>
      </section>
    </>
    </Localized>
  )
}
