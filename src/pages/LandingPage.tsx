import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  ChevronLeft,
  Cpu,
  Droplets,
  Gauge,
  Languages,
  Leaf,
  Lightbulb,
  ShieldCheck,
  Waves,
  Wrench,
  Zap,
} from 'lucide-react'
import { Localized } from '../Localized'
import { ElectricityStatusNotice } from '../components/ElectricityStatusNotice'
import { translateText } from '../i18n'
import { api } from '../lib/api'
import type { Lang } from '../types'

const kitOptions = [
  {
    value: 'both' as const,
    icon: Cpu,
    color: 'teal',
    title: 'باقة الماء والكهرباء (تكامل الكهرباء مخطط)',
    desc: 'تدعم النسخة الحالية حساس تدفق الماء؛ يتطلب قياس الكهرباء اختيار حساس مناسب ومعايرته ميدانياً قبل توفيره.',
  },
  {
    value: 'water' as const,
    icon: Droplets,
    color: 'blue',
    title: 'باقة مراقبة المياه',
    desc: 'حساس لرصد مؤشرات التدفق وإصدار تنبيهات حسب الحدود المضبوطة؛ التنبيه لا يؤكد وجود تسرب.',
  },
  {
    value: 'electric' as const,
    icon: Zap,
    color: 'orange',
    title: 'باقة الكهرباء (مرحلة مخططة)',
    desc: 'قياس كهربائي ميداني غير متاح ضمن العتاد المرفق حالياً؛ يتطلب حساساً متوافقاً ومعايرة واختباراً ميدانياً.',
  },
]

export function LandingPage({ lang, toggleLang }: { lang: Lang; toggleLang: () => void }) {
  const navigate = useNavigate()
  const [resourceScope, setResourceScope] = useState<'water' | 'electric' | 'both'>('both')
  const [unitCount, setUnitCount] = useState(1)
  const [contactName, setContactName] = useState('')
  const [businessName, setBusinessName] = useState('')
  const [businessType, setBusinessType] = useState('تعاونية فلاحية')
  const [city, setCity] = useState('')
  const [address, setAddress] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [notes, setNotes] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [orderError, setOrderError] = useState('')
  const [submittedOrder, setSubmittedOrder] = useState<any>(null)

  const submitHardwareOrder = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSubmitting(true)
    setOrderError('')
    try {
      const created = await api('/hardware-orders', {
        method: 'POST',
        body: JSON.stringify({
          contact_name: contactName,
          business_name: businessName,
          business_type: businessType,
          city,
          address,
          phone,
          email,
          resource_scope: resourceScope,
          unit_count: unitCount,
          notes,
        }),
      })
      setSubmittedOrder(created)
      setContactName('')
      setBusinessName('')
      setCity('')
      setAddress('')
      setPhone('')
      setEmail('')
      setNotes('')
      setUnitCount(1)
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : ''
      const offline = /failed to fetch|networkerror|fetch failed/i.test(message)
      setOrderError(
        offline
          ? translateText('تعذر الاتصال بخادم التطبيق. شغّله بالأمر npm run server ثم أعد المحاولة.', lang)
          : translateText(message || 'تعذر إرسال طلب تركيب الأجهزة', lang),
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Localized lang={lang}>
      <div className="landing">
        <nav className="public-nav">
          <button className="brand" onClick={() => navigate('/')}>
            <img className="brand-symbol brand-full-logo" src="/watflow-logo.png" alt="WatFlow" />
          </button>
          <div className="nav-actions">
            <button className="text-btn" onClick={toggleLang}>
              <Languages size={18} />
              {lang === 'ar' ? 'FR' : 'AR'}
            </button>
            <button
              className="btn ghost"
              onClick={() => document.getElementById('hardware-order')?.scrollIntoView({ behavior: 'smooth' })}
            >
              <Cpu size={16} />
              {lang === 'ar' ? 'اطلب تركيب الأجهزة' : 'Commander le matériel'}
            </button>
            <button className="btn ghost" onClick={() => navigate('/login/client')}>
              {lang === 'ar' ? 'دخول العملاء' : 'Espace client'}
            </button>
            <button className="btn outline" onClick={() => navigate('/login/worker')}>
              {lang === 'ar' ? 'دخول المهنيين' : 'Espace professionnel'}
            </button>
            <button className="btn primary" onClick={() => navigate('/app/dashboard')}>
              {lang === 'ar' ? 'جرب النموذج' : 'Essayer'}
            </button>
          </div>
        </nav>

        <header className="hero-section">
          <div className="hero-copy">
            <div className="eyebrow">
              <span className="pulse-dot" />
              حل مبتكر مغربي للترشيد الذكي
            </div>
            <h1>
              {lang === 'ar' ? (
                <>
                  راقب استهلاكك،
                  <br />
                  <span>اكتشف الهدر، ووفّر أموالك.</span>
                </>
              ) : (
                <>
                  Surveillez votre consommation,
                  <br />
                  <span>repérez les anomalies de consommation.</span>
                </>
              )}
            </h1>
            <p>
              {lang === 'ar'
                ? 'حل رقمي ذكي يساعد التعاونيات والضيعات والأنشطة المهنية في المغرب على مراقبة الماء والكهرباء واكتشاف الهدر قبل أن يتحول إلى خسائر مالية.'
                : 'Une solution intelligente pour surveiller l’eau et l’électricité des activités professionnelles au Maroc.'}
            </p>
            <div className="hero-actions">
              <button
                className="btn primary large"
                onClick={() => document.getElementById('hardware-order')?.scrollIntoView({ behavior: 'smooth' })}
              >
                {lang === 'ar' ? 'اطلب تركيب أجهزة المراقبة' : 'Commander l’installation matériel'}{' '}
                <ChevronLeft size={18} />
              </button>
              <button className="btn outline large" onClick={() => navigate('/app/simulation')}>
                {lang === 'ar' ? 'تجربة التطبيق' : 'Démo interactive'}
              </button>
            </div>
            <div className="trust-row">
              <span>
                <ShieldCheck size={17} />
                بيانات محاكاة واضحة
              </span>
              <span className="electricity-plan-chip">{translateText('الكهرباء: توضيحي فقط، والتكامل الميداني مخطط', lang)}</span>
              <span>
                <Leaf size={17} />
                حل مستدام وقابل للتطوير
              </span>
            </div>
          </div>

          <div className="hero-visual">
            <div className="orbit orbit-one" />
            <div className="orbit orbit-two" />
            <div className="monitor-card">
              <div className="monitor-top">
                <div>
                  <small>الاستهلاك اليومي</small>
                  <strong>67.4 m³</strong>
                </div>
                <span className="status-chip">
                  <span />
                  نشط
                </span>
              </div>
              <div className="mini-chart">
                <div className="chart-bars">
                  {[42, 58, 48, 72, 62, 86, 68, 92, 76, 88].map((h, i) => (
                    <span key={i} style={{ height: `${h}%` }} />
                  ))}
                </div>
              </div>
              <div className="monitor-grid">
                <div>
                  <Droplets size={18} />
                  <span>الماء</span>
                  <strong>9.6 m³</strong>
                </div>
                <div>
                  <Zap size={18} />
                  <span>الكهرباء</span>
                  <strong>44 kWh</strong>
                </div>
              </div>
            </div>
            <div className="float-alert">
              <AlertTriangle size={21} />
              <div>
                <small>تنبيه تجريبي</small>
                <strong>اكتشاف تدفق غير طبيعي</strong>
              </div>
            </div>
          </div>
        </header>

        <section className="problem-section" id="solution">
          <div className="section-heading">
            <span>01 — المشكلة والحل</span>
            <h2>من المفاجأة بالفواتير إلى التدخل المبكر</h2>
          </div>
          <div className="problem-grid">
            <article>
              <div className="icon-box red">
                <AlertTriangle />
              </div>
              <h3>المشكلة</h3>
              <p>غالباً لا يُكتشف التسرب أو الاستهلاك غير المبرر إلا بعد وصول فاتورة مرتفعة.</p>
            </article>
            <article>
              <div className="icon-box teal">
                <Activity />
              </div>
              <h3>التتبع الذكي</h3>
              <p>قياس الاستهلاك وتحليل أنماط الاستخدام باستمرار عبر واجهة موحدة.</p>
            </article>
            <article>
              <div className="icon-box orange">
                <Lightbulb />
              </div>
              <h3>ترشيد محتمل</h3>
              <p>مؤشرات تساعد على مراجعة الاستهلاك؛ ويتوقف أي خفض محتمل على التحقق والتدخل المناسب.</p>
            </article>
          </div>
        </section>

        <section className="features-section">
          <div className="section-heading">
            <span>02 — المميزات</span>
            <h2>نظرة شاملة لكل مورد ومعدة</h2>
          </div>
          <div className="feature-grid">
            {[
              [Droplets, 'مراقبة المياه', 'تتبع التدفق والاستهلاك اليومي والشهري'],
              [Zap, 'تكامل الكهرباء مخطط', 'يلزم حساس متوافق ومعايرة ميدانية قبل توفير قياسات كهربائية فعلية'],
              [Bell, 'تنبيهات ذكية', 'إشعارات حسب مستوى الخطورة'],
              [BarChart3, 'تحليلات وتقارير', 'رسوم تفاعلية وتقارير قابلة للتصدير'],
              [Gauge, 'حساب الخسائر', 'تقدير التكلفة المالية للماء والهدر'],
              [Cpu, 'تركيب أجهزة المراقبة', 'حساس ماء، وتقييم تكامل الكهرباء المخطط'],
            ].map(([Icon, title, text]: any) => (
              <article key={title}>
                <div className="feature-icon">
                  <Icon size={22} />
                </div>
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="landing-hardware" id="hardware-order">
          <div className="section-heading">
            <span>03 — طلب تركيب الأجهزة</span>
            <h2>اطلب خدمة تركيب نظام WatFlow في موقعك</h2>
            <p>
              ندرس توافق الحساسات وطريقة التركيب قبل تأكيد الطلب. القياس الكهربائي والمعايرة الميدانية لم يتم التحقق منهما بعد؛ وأي تنبيه مؤشّر يحتاج إلى فحص موقعي ولا يعد تأكيداً للتسرب أو الوفر.
            </p>
          </div>

          <ElectricityStatusNotice lang={lang} />

          <div className="hardware-order-shell">
            <div className="hardware-kits">
              {kitOptions.map(kit => (
                <button
                  type="button"
                  key={kit.value}
                  className={`panel hardware-kit-card${resourceScope === kit.value ? ' selected' : ''}`}
                  onClick={() => setResourceScope(kit.value)}
                >
                  <div className={`service-icon ${kit.color === 'teal' ? 'green' : kit.color}`}>
                    <kit.icon size={20} />
                  </div>
                  <div>
                    <h3>{kit.title}</h3>
                    <p>{kit.desc}</p>
                  </div>
                </button>
              ))}
              <div className="hardware-includes panel">
                <h4>
                  <Wrench size={17} /> ما يشمله التركيب الميداني
                </h4>
                <ul>
                  <li>
                    <Waves size={15} /> معاينة نقاط الماء والمضخات ولوحة الكهرباء
                  </li>
                  <li>
                    <Cpu size={15} /> تثبيت الحساسات وضبط الاتصال عبر Wi-Fi أو MQTT
                  </li>
                  <li>
                    <ShieldCheck size={15} /> ربط القراءات مباشرة بلوحة تحكم مؤسستك
                  </li>
                </ul>
              </div>
            </div>

            <article className="panel hardware-form-card">
              <h3>استمارة طلب التركيب</h3>
              <p className="hardware-form-sub">
                تُسجَّل البيانات للتنسيق الميداني فقط. لا يتطلب الطلب دفعاً إلكترونياً الآن.
              </p>
              {orderError && (
                <p className="service-message error" role="alert">
                  {orderError}
                </p>
              )}
              {submittedOrder && (
                <p className="service-message success" role="status">
                  {lang === 'fr'
                    ? `Votre commande d’installation matériel a été enregistrée (n° #${submittedOrder.id}). Nous vous contacterons par téléphone pour confirmer le rendez-vous.`
                    : `تم تسجيل طلب تركيب الأجهزة بنجاح (رقم الطلب #${submittedOrder.id}). سنتواصل معك عبر الهاتف لتأكيد موعد المعاينة والتركيب.`}
                </p>
              )}
              <form className="service-form" onSubmit={submitHardwareOrder}>
                <label>
                  الاسم الكامل
                  <input
                    value={contactName}
                    onChange={e => setContactName(e.target.value)}
                    maxLength={100}
                    required
                    placeholder="اسم المسؤول عن الموقع"
                  />
                </label>
                <label>
                  اسم المؤسسة أو الضيعة
                  <input
                    value={businessName}
                    onChange={e => setBusinessName(e.target.value)}
                    maxLength={120}
                    required
                    placeholder="تعاونية، ضيعة، ورشة..."
                  />
                </label>
                <label>
                  نوع النشاط
                  <select value={businessType} onChange={e => setBusinessType(e.target.value)}>
                    <option value="تعاونية فلاحية">تعاونية فلاحية</option>
                    <option value="ضيعة فلاحية">ضيعة فلاحية</option>
                    <option value="مغسلة">مغسلة</option>
                    <option value="ورشة حرفية">ورشة حرفية</option>
                    <option value="محل تجاري">محل تجاري</option>
                    <option value="نشاط آخر">نشاط آخر</option>
                  </select>
                </label>
                <label>
                  عدد نقاط القياس التقديري
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={unitCount}
                    onChange={e => setUnitCount(Math.max(1, Number(e.target.value) || 1))}
                    required
                  />
                </label>
                <label>
                  المدينة
                  <input
                    value={city}
                    onChange={e => setCity(e.target.value)}
                    maxLength={100}
                    required
                    placeholder="مثال: العيون، أكادير..."
                  />
                </label>
                <label>
                  رقم الهاتف
                  <input
                    type="tel"
                    value={phone}
                    onChange={e => setPhone(e.target.value)}
                    pattern="[+0-9()\s-]{8,20}"
                    required
                    placeholder="+212 6..."
                  />
                </label>
                <label className="service-wide">
                  العنوان أو موقع التركيب
                  <input
                    value={address}
                    onChange={e => setAddress(e.target.value)}
                    maxLength={240}
                    required
                    placeholder="الحي، المنطقة الفلاحية، أو المسار"
                  />
                </label>
                <label className="service-wide">
                  البريد الإلكتروني (اختياري)
                  <input
                    type="email"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    maxLength={254}
                    placeholder="contact@exemple.ma"
                  />
                </label>
                <label className="service-wide">
                  تفاصيل إضافية عن التجهيزات
                  <textarea
                    value={notes}
                    onChange={e => setNotes(e.target.value)}
                    maxLength={1000}
                    placeholder="مثال: مضخة بئر بقدرة 5kW وخزان سقي، نرغب في مراقبة التدفق والاستهلاك الليلي..."
                  />
                </label>
                <button type="submit" className="btn primary service-wide" disabled={submitting}>
                  <Cpu size={17} />
                  {submitting ? 'جارٍ إرسال الطلب...' : 'إرسال طلب تركيب الأجهزة'}
                </button>
              </form>
            </article>
          </div>
        </section>

        <section className="audience-section">
          <div>
            <span className="eyebrow">مناسب لمختلف الأنشطة</span>
            <h2>مصمم للاحتياجات المحلية في المغرب</h2>
          </div>
          <div className="audience-list">
            <span>تعاونيات فلاحية</span>
            <span>ضيعات صغيرة</span>
            <span>مغاسل</span>
            <span>ورشات حرفية</span>
            <span>محلات تجارية</span>
            <span>مقاولات صغيرة</span>
          </div>
        </section>
      </div>
    </Localized>
  )
}
