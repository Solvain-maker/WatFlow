import { useEffect, useState, type FormEvent } from 'react'
import { Localized } from '../Localized'
import { PageTitle } from '../components/PageTitle'
import { translateText } from '../i18n'
import { api } from '../lib/api'
import type { Lang, ShellProps } from '../types'

export function SettingsPage(props: ShellProps) {
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [error, setError] = useState('')
  const [settingsId, setSettingsId] = useState<number | null>(null)
  const [businessInfo, setBusinessInfo] = useState({ business_name: '', business_type: '', city: '', address: '' })
  const [thresholds, setThresholds] = useState({ water: 10, electricity: 50 })
  const [preferences, setPreferences] = useState({
    work_start: '08:00',
    work_end: '18:00',
    notifications_enabled: true,
    currency: 'DH',
    language: props.lang,
  })

  const { setWaterTariff, setElectricTariff, setCurrency } = props

  useEffect(() => {
    let alive = true
    Promise.all([api('/settings'), api('/business')])
      .then(([row, business]: [any, any]) => {
        if (!alive) return
        if (!row || !business) throw new Error('تعذر تحميل إعدادات المؤسسة')
        setSettingsId(row.id)
        setWaterTariff(row.water_tariff)
        setElectricTariff(row.electricity_tariff)
        setCurrency('DH')
        setThresholds({ water: row.water_threshold, electricity: row.electricity_threshold })
        setPreferences({
          work_start: row.work_start || '08:00',
          work_end: row.work_end || '18:00',
          notifications_enabled: Boolean(row.notifications_enabled),
          currency: 'DH',
          language: row.language || 'ar',
        })
        setBusinessInfo({
          business_name: business.business_name,
          business_type: business.business_type,
          city: business.city,
          address: business.address,
        })
      })
      .catch(() => {
        if (alive) setError(translateText('تعذر تحميل إعدادات المؤسسة. أعد المحاولة قبل الحفظ.', props.lang))
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => { alive = false }
  }, [loadAttempt, props.lang, setCurrency, setElectricTariff, setWaterTariff])

  const retryLoad = () => {
    setLoading(true)
    setLoadAttempt(value => value + 1)
  }

  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (saving) return
    setSaving(true)
    setError('')
    setSaved(false)
    const fd = new FormData(e.currentTarget)
    try {
      await Promise.all([
        api('/business', {
          method: 'PUT',
          body: JSON.stringify({
            business_name: fd.get('business_name'),
            business_type: fd.get('business_type'),
            city: fd.get('city'),
            address: fd.get('address'),
          }),
        }),
        settingsId &&
          api('/settings', {
            method: 'PUT',
            body: JSON.stringify({
              id: settingsId,
              water_tariff: props.waterTariff,
              electricity_tariff: props.electricTariff,
              water_threshold: Number(fd.get('water_threshold')),
              electricity_threshold: Number(fd.get('electricity_threshold')),
              language: preferences.language,
              work_start: preferences.work_start,
              work_end: preferences.work_end,
              notifications_enabled: preferences.notifications_enabled,
              currency: preferences.currency,
            }),
          }),
      ])
      props.setCurrency(preferences.currency)
      if (preferences.language !== props.lang) props.toggleLang()
      window.dispatchEvent(new Event('dlww-business-updated'))
      setSaved(true)
    } catch (reason) {
      setSaved(false)
      setError(translateText(reason instanceof Error ? reason.message : 'تعذر حفظ الإعدادات. تأكد من تشغيل خادم البيانات.', props.lang))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Localized lang={props.lang}>
    <>
      <PageTitle title="الإعدادات" subtitle="تخصيص بيانات المؤسسة والتعريفات والحدود" lang={props.lang} source="application" />
      {error && (
        <p className="service-message error" role="alert">
          {error}
        </p>
      )}
      <form className="settings-form" onSubmit={save}>
        <section className="settings-section">
          <h3>بيانات المؤسسة</h3>
          <div className="form-grid">
            <label>
              اسم المؤسسة
              <input
                name="business_name"
                value={businessInfo.business_name}
                onChange={e => setBusinessInfo({ ...businessInfo, business_name: e.target.value })}
              />
            </label>
            <label>
              نوع النشاط
              <select
                name="business_type"
                value={businessInfo.business_type}
                onChange={e => setBusinessInfo({ ...businessInfo, business_type: e.target.value })}
              >
                <option>تعاونية فلاحية</option>
                <option>مغسلة</option>
                <option>ورشات حرفية</option>
                <option>محل تجاري</option>
              </select>
            </label>
            <label>
              المدينة
              <select
                name="city"
                value={businessInfo.city}
                onChange={e => setBusinessInfo({ ...businessInfo, city: e.target.value })}
              >
                <option>العيون</option>
                <option>الدار البيضاء</option>
                <option>الرباط</option>
                <option>أكادير</option>
                <option>مراكش</option>
                <option>فاس</option>
                <option>طنجة</option>
                <option>الداخلة</option>
                <option>كلميم</option>
                <option>وجدة</option>
                <option>سطات</option>
                <option>بني ملال</option>
                <option>مكناس</option>
                <option>الصويرة</option>
              </select>
            </label>
            <label>
              العنوان
              <input
                name="address"
                value={businessInfo.address}
                onChange={e => setBusinessInfo({ ...businessInfo, address: e.target.value })}
              />
            </label>
          </div>
        </section>

        <section className="settings-section">
          <h3>التعريفات والحدود</h3>
          <div className="form-grid">
            <label>
              سعر الماء (DH/m³)
              <input
                type="number"
                step="0.01"
                value={props.waterTariff}
                onChange={e => props.setWaterTariff(Number(e.target.value))}
              />
            </label>
            <label>
              سعر الكهرباء (DH/kWh)
              <input
                type="number"
                step="0.01"
                value={props.electricTariff}
                onChange={e => props.setElectricTariff(Number(e.target.value))}
              />
            </label>
            <label>
              حد الماء (m³/min)
              <input
                name="water_threshold"
                type="number"
                value={thresholds.water}
                onChange={e => setThresholds({ ...thresholds, water: Number(e.target.value) })}
              />
            </label>
            <label>
              حد الكهرباء (kWh/min)
              <input
                name="electricity_threshold"
                type="number"
                value={thresholds.electricity}
                onChange={e => setThresholds({ ...thresholds, electricity: Number(e.target.value) })}
              />
            </label>
            <label>
              بداية الدوام
              <input
                type="time"
                value={preferences.work_start}
                onChange={e => setPreferences({ ...preferences, work_start: e.target.value })}
              />
            </label>
            <label>
              نهاية الدوام
              <input
                type="time"
                value={preferences.work_end}
                onChange={e => setPreferences({ ...preferences, work_end: e.target.value })}
              />
            </label>
            <label>
              اللغة
              <select
                value={preferences.language}
                onChange={e => setPreferences({ ...preferences, language: e.target.value as Lang })}
              >
                <option value="ar">العربية</option>
                <option value="fr">Français</option>
              </select>
            </label>
            <label>
              العملة
              <select
                value={preferences.currency}
                onChange={e => setPreferences({ ...preferences, currency: e.target.value })}
              >
                <option value="DH">DH</option>
              </select>
            </label>
            <label>
              الإشعارات
              <input
                type="checkbox"
                checked={preferences.notifications_enabled}
                onChange={e => setPreferences({ ...preferences, notifications_enabled: e.target.checked })}
              />
            </label>
          </div>
        </section>

        <div className="settings-footer">
          <span role={saving ? 'status' : undefined}>{saving ? 'جارٍ حفظ الإعدادات…' : saved ? 'تم حفظ الإعدادات بنجاح' : 'يتم حفظ التغييرات في قاعدة البيانات'}</span>
          {error && <button type="button" className="btn outline" disabled={loading || saving} onClick={retryLoad}>{props.lang === 'fr' ? 'Réessayer le chargement' : 'إعادة تحميل الإعدادات'}</button>}
          <button type="submit" className="btn primary" disabled={saving || loading || Boolean(error) || !settingsId}>{loading ? 'جارٍ تحميل الإعدادات…' : saving ? 'جارٍ الحفظ…' : 'حفظ الإعدادات'}</button>
        </div>
      </form>
    </>
    </Localized>
  )
}
