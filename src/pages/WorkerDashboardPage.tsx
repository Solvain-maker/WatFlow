import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Localized } from '../Localized'
import { BriefcaseBusiness, Wrench, Zap } from 'lucide-react'
import { PageTitle } from '../components/PageTitle'
import { translateText } from '../i18n'
import { api } from '../lib/api'
import type { ShellProps } from '../types'

export function WorkerDashboardPage(props: ShellProps) {
  const [profile, setProfile] = useState<any>(null)
  const [jobs, setJobs] = useState<any[]>([])
  const [professional, setProfessional] = useState({
    display_name: '',
    phone: '',
    city: '',
    specialties: ['plumber'],
    bio: '',
  })
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState(false)
  const [profileLoading, setProfileLoading] = useState(true)
  const [jobsLoading, setJobsLoading] = useState(true)
  const [profileLoadAttempt, setProfileLoadAttempt] = useState(0)

  const refresh = useCallback(async () => {
    setJobsLoading(true)
    try {
      const row = await api('/services/requests')
      setJobs(row)
      setError('')
    } catch (reason) {
      setError(translateText(reason instanceof Error ? reason.message : 'تعذر تحميل المهام', props.lang))
    } finally {
      setJobsLoading(false)
    }
  }, [props.lang])

  useEffect(() => {
    let alive = true
    const loadProfile = async () => {
      setProfileLoading(true)
      try {
        const row = await api('/services/profile')
        if (!alive) return
        setProfile(row)
        if (row) {
          setProfessional({
            display_name: row.display_name,
            phone: row.phone,
            city: row.city,
            specialties: row.specialties,
            bio: row.bio || '',
          })
          await refresh()
        } else {
          setJobsLoading(false)
        }
        setError('')
      } catch (reason) {
        if (alive) setError(translateText(reason instanceof Error ? reason.message : 'تعذر تحميل الملف المهني', props.lang))
      } finally {
        if (alive) setProfileLoading(false)
      }
    }
    void loadProfile()
    return () => { alive = false }
  }, [props.lang, profileLoadAttempt, refresh])

  const saveProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const row = await api('/services/profile', { method: 'PUT', body: JSON.stringify(professional) })
      setProfile(row)
      setNotice('تم حفظ ملفك المهني، وأصبحت المهام المناسبة متاحة لك.')
      await refresh()
    } catch (reason) {
      setError(translateText(reason instanceof Error ? reason.message : 'تعذر حفظ الملف المهني', props.lang))
    } finally {
      setSaving(false)
    }
  }

  const updateRequest = async (id: number, action: 'accept' | 'complete' | 'decline' | 'dispute') => {
    let completionProof: string | undefined
    let disputeReason: string | undefined
    if (action === 'complete') {
      completionProof = window.prompt(props.lang === 'fr' ? 'Décrivez brièvement la preuve d’achèvement du service :' : 'اكتب إثباتاً موجزاً لإنجاز الخدمة:') || ''
      if (completionProof.trim().length < 10) {
        setError(props.lang === 'fr' ? 'Une preuve d’au moins 10 caractères est requise.' : 'أدخل إثباتاً للإنجاز لا يقل عن 10 أحرف.')
        return
      }
    }
    if (action === 'dispute') {
      disputeReason = window.prompt(props.lang === 'fr' ? 'Expliquez le motif du litige (10 caractères minimum) :' : 'اكتب سبب النزاع (10 أحرف على الأقل):')?.trim()
      if (!disputeReason || disputeReason.length < 10) {
        setError(props.lang === 'fr' ? 'Un motif de litige d’au moins 10 caractères est requis.' : 'اكتب سبب النزاع بوضوح (10 أحرف على الأقل).')
        return
      }
    }
    setSaving(true)
    setError('')
    setNotice('')
    try {
      await api(`/services/requests/${id}`, { method: 'PATCH', body: JSON.stringify({ action, ...(completionProof ? { completion_proof: completionProof } : {}), ...(disputeReason ? { dispute_reason: disputeReason } : {}) }) })
      setNotice(
        action === 'accept'
          ? 'تم إسناد المهمة إليك.'
          : action === 'complete'
            ? 'تم تسجيل إنجاز المهمة.'
            : action === 'dispute'
              ? 'تم إرسال النزاع للمراجعة.'
              : 'اعتذرت عن الطلب، وأصبح بإمكان العميل اختيار مهني آخر.',
      )
      await refresh()
    } catch (reason) {
      setError(translateText(reason instanceof Error ? reason.message : 'تعذر تحديث المهمة', props.lang))
    } finally {
      setSaving(false)
    }
  }

  const openJobs = jobs.filter(job => job.status === 'pending').length
  const assignedJobs = jobs.filter(job => job.status === 'assigned' && job.assigned_technician_id === profile?.user_id).length
  const completedJobs = jobs.filter(
    job => job.status === 'completed' && job.assigned_technician_id === profile?.user_id,
  ).length

  return (
    <Localized lang={props.lang}>
    <>
      <PageTitle
        title="لوحة المهني"
        subtitle="أدر ملفك واستقبل طلبات العملاء المناسبة لتخصصك ومدينتك"
        action={
          profile ? (
            <span className="simulation-chip">
              <bdi translate="no">{profile.city}</bdi> · {profile.specialties.map((s: string) => (s === 'plumber' ? 'سباكة' : 'كهرباء')).join('، ')}
            </span>
          ) : undefined
        }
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

      {profileLoading && <p className="service-message" role="status">جارٍ تحميل الملف المهني…</p>}
      {error && !profileLoading && !profile && <button type="button" className="btn outline" onClick={() => setProfileLoadAttempt(value => value + 1)}>إعادة المحاولة</button>}
      {!profileLoading && !profile ? (
        <section className="panel worker-onboarding">
          <div className="service-heading">
            <div className="service-icon green">
              <BriefcaseBusiness />
            </div>
            <div>
              <h2>أنشئ ملفك المهني</h2>
              <p>أكمل بياناتك لتظهر للعملاء وتستقبل طلبات الخدمة في منطقتك.</p>
            </div>
          </div>
          <form className="service-form worker-profile-form" onSubmit={saveProfile}>
            <label>
              الاسم المهني
              <input
                value={professional.display_name}
                onChange={e => setProfessional({ ...professional, display_name: e.target.value })}
                maxLength={100}
                required
              />
            </label>
            <label>
              رقم الهاتف
              <input
                type="tel"
                value={professional.phone}
                onChange={e => setProfessional({ ...professional, phone: e.target.value })}
                pattern="[+0-9()\s-]{8,20}"
                required
              />
            </label>
            <label>
              المدينة
              <input
                value={professional.city}
                onChange={e => setProfessional({ ...professional, city: e.target.value })}
                maxLength={100}
                required
              />
            </label>
            <fieldset className="service-wide specialty-field">
              <legend>التخصصات التي تقدمها</legend>
              <label>
                <input
                  type="checkbox"
                  checked={professional.specialties.includes('plumber')}
                  onChange={e =>
                    setProfessional({
                      ...professional,
                      specialties: e.target.checked
                        ? [...new Set([...professional.specialties, 'plumber'])]
                        : professional.specialties.filter(item => item !== 'plumber'),
                    })
                  }
                />{' '}
                سباكة
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={professional.specialties.includes('electrician')}
                  onChange={e =>
                    setProfessional({
                      ...professional,
                      specialties: e.target.checked
                        ? [...new Set([...professional.specialties, 'electrician'])]
                        : professional.specialties.filter(item => item !== 'electrician'),
                    })
                  }
                />{' '}
                كهرباء
              </label>
            </fieldset>
            <label className="service-wide">
              نبذة عن خبرتك
              <textarea
                value={professional.bio}
                onChange={e => setProfessional({ ...professional, bio: e.target.value })}
                maxLength={400}
                placeholder="اكتب خبرتك والخدمات التي تقدمها"
              />
            </label>
            <button type="submit" className="btn primary service-wide" disabled={saving}>
              {saving ? 'جارٍ الحفظ...' : 'حفظ الملف وبدء استقبال الطلبات'}
            </button>
          </form>
        </section>
      ) : (
        <>
          <section className="worker-summary panel">
            <div>
              <div className="service-heading">
                <div className="service-icon green">
                  <BriefcaseBusiness />
                </div>
                <div>
                  <h2>مرحباً، <bdi translate="no">{profile.display_name}</bdi></h2>
                  <p>
                    <bdi translate="no">{profile.city}</bdi> ·{' '}
                    {profile.specialties.map((s: string) => (s === 'plumber' ? 'سباكة' : 'كهرباء')).join('، ')} ·{' '}
                    <bdi translate="no">{profile.phone}</bdi>
                  </p>
                  <span
                    className={`worker-verification${profile.verification_status === 'verified' ? ' verified' : ''}`}
                  >
                    {profile.verification_status === 'verified'
                      ? 'موثق الهوية من WatFlow'
                      : 'لم تتم مراجعة الهوية من WatFlow بعد'}
                  </span>
                </div>
              </div>
            </div>
            <button type="button" className="btn outline" onClick={() => setProfile(null)}>
              تعديل الملف المهني
            </button>
          </section>

          <div className="worker-stats">
            <article className="panel">
              <span>طلبات مناسبة متاحة</span>
              <strong>{openJobs}</strong>
            </article>
            <article className="panel">
              <span>مهام قيد التنفيذ</span>
              <strong>{assignedJobs}</strong>
            </article>
            <article className="panel">
              <span>مهام مكتملة</span>
              <strong>{completedJobs}</strong>
            </article>
          </div>

          <section className="service-requests-section worker-jobs">
            <div className="section-title-row">
              <div>
                <h2>الطلبات الموجهة إليك</h2>
                <p>راجع وصف الطلب والمدينة، ثم اقبل الطلب أو اعتذر عنه. يظهر رقم العميل والعنوان الدقيق بعد القبول.</p>
              </div>
              <button type="button" className="btn outline" disabled={jobsLoading} onClick={() => void refresh()}>
                تحديث المهام
              </button>
            </div>
            <div className="service-request-list">
              {jobsLoading ? <p className="service-message" role="status">جارٍ تحميل المهام…</p> : jobs.length === 0 && !error ? (
                <article className="panel empty-state">لا توجد طلبات مناسبة حالياً. ستظهر الطلبات الجديدة هنا.</article>
              ) : jobs.length > 0 ? (
                jobs.map(job => (
                  <article className="panel service-request-card" key={job.id}>
                    <div className="request-main">
                      <div className={`service-icon ${job.category === 'plumber' ? 'blue' : 'orange'}`}>
                        {job.category === 'plumber' ? <Wrench /> : <Zap />}
                      </div>
                      <div>
                        <div className="request-title">
                          <h3>{job.category === 'plumber' ? 'طلب سباكة' : 'طلب كهرباء'}</h3>
                          <span className={`request-status ${job.status}`}>
                            {job.status === 'pending'
                              ? 'بانتظار ردك'
                              : job.status === 'assigned'
                                ? 'قيد التنفيذ'
                                : job.status === 'completed'
                                  ? 'مكتمل'
                                  : job.status === 'disputed'
                                    ? 'متنازع عليه'
                                    : 'ملغى'}
                          </span>
                          <span className={job.urgency === 'urgent' ? 'urgency urgent' : 'urgency'}>
                            {job.urgency === 'urgent' ? 'مستعجل' : 'عادي'}
                          </span>
                        </div>
                        <p translate="no"><bdi translate="no">{job.description}</bdi></p>
                        {job.status === 'disputed' && <p className="service-message" role="status">النزاع قيد المراجعة الإدارية: <bdi translate="no">{job.dispute_reason}</bdi></p>}
                        <div className="request-meta">
                          <span>العميل: <bdi translate="no">{job.requester_name}</bdi></span>
                          <span>
                            <bdi translate="no">{job.city}</bdi>
                            · {job.contact_shared ? <bdi translate="no">{job.address}</bdi> : <span>العنوان الدقيق بعد قبول المهمة</span>}
                          </span>
                          {job.contact_shared && <span>هاتف العميل: <bdi translate="no">{job.phone}</bdi></span>}
                          <time>
                            {new Date(job.created_at).toLocaleString(props.lang === 'fr' ? 'fr-FR' : 'ar-MA', {
                              dateStyle: 'short',
                              timeStyle: 'short',
                            })}
                          </time>
                        </div>
                      </div>
                    </div>
                    <div className="request-actions">
                      {job.status === 'pending' && (
                        <>
                          <button
                            type="button"
                            className="btn primary"
                            disabled={saving}
                            onClick={() => updateRequest(job.id, 'accept')}
                          >
                            قبول الطلب
                          </button>
                          <button
                            type="button"
                            className="btn outline"
                            disabled={saving}
                            onClick={() => updateRequest(job.id, 'decline')}
                          >
                            اعتذار
                          </button>
                        </>
                      )}
                      {job.status === 'assigned' && job.assigned_technician_id === profile.user_id && (
                        <>
                          <button type="button" className="btn primary" disabled={saving} onClick={() => updateRequest(job.id, 'complete')}>تسجيل الإنجاز</button>
                          <button type="button" className="btn outline" disabled={saving} onClick={() => updateRequest(job.id, 'dispute')}>فتح نزاع</button>
                        </>
                      )}
                      {job.status === 'completed' && job.assigned_technician_id === profile.user_id && (
                        <button type="button" className="btn outline" disabled={saving} onClick={() => updateRequest(job.id, 'dispute')}>فتح نزاع حول الإكمال</button>
                      )}
                    </div>
                  </article>
                ))
              ) : <button type="button" className="btn outline" onClick={() => void refresh()}>إعادة تحميل المهام</button>}
            </div>
          </section>
        </>
      )}
    </>
    </Localized>
  )
}
