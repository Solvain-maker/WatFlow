import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { BriefcaseBusiness, Languages, ShieldCheck } from 'lucide-react'
import { Localized } from '../Localized'
import { translateText } from '../i18n'
import { api } from '../lib/api'
import type { AccountRole, Lang } from '../types'

const cityOptions = [
  ['العيون', 'Laayoune'],
  ['الدار البيضاء', 'Casablanca'],
  ['الرباط', 'Rabat'],
  ['أكادير', 'Agadir'],
  ['مراكش', 'Marrakech'],
  ['فاس', 'Fes'],
  ['طنجة', 'Tangier'],
  ['الداخلة', 'Dakhla'],
  ['كلميم', 'Guelmim'],
  ['وجدة', 'Oujda'],
  ['سطات', 'Settat'],
  ['بني ملال', 'Beni Mellal'],
  ['مكناس', 'Meknes'],
  ['الصويرة', 'Essaouira'],
] as const

export function LoginPage({
  portalRole,
  lang,
  toggleLang,
  onAuthenticated,
}: {
  portalRole: 'client' | 'worker'
  lang: Lang
  toggleLang: () => void
  onAuthenticated: (role: AccountRole, name?: string) => void
}) {
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [businessName, setBusinessName] = useState('')
  const [businessType, setBusinessType] = useState('')
  const [city, setCity] = useState('')
  const [registering, setRegistering] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [resetToken, setResetToken] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [resetMessage, setResetMessage] = useState('')
  const [error, setError] = useState('')

  const accountType = portalRole
  const french = lang === 'fr'

  const requestReset = async () => {
    setError('')
    setResetMessage('')
    try {
      const res = await api('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      })
      if (res.dev_reset_token) {
        setResetToken(res.dev_reset_token)
      }
      setResetMessage(
        french
          ? 'Si cet e-mail est enregistré, un jeton de réinitialisation a été généré.'
          : res.message || 'إذا كان البريد مسجلاً فسيتم إرسال رمز الاستعادة.',
      )
    } catch (reason) {
      setError(translateText(reason instanceof Error ? reason.message : 'تعذر طلب استعادة كلمة المرور', lang))
    }
  }

  const submitReset = async () => {
    setError('')
    setResetMessage('')
    try {
      const res = await api('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token: resetToken, new_password: newPassword }),
      })
      setResetMessage(
        french
          ? 'Mot de passe mis à jour. Vous pouvez maintenant vous connecter.'
          : res.message || 'تم تحديث كلمة المرور بنجاح.',
      )
      setResetting(false)
      setResetToken('')
      setNewPassword('')
    } catch (reason) {
      setError(translateText(reason instanceof Error ? reason.message : 'تعذر تحديث كلمة المرور', lang))
    }
  }

  const login = async (demo = false) => {
    setError('')
    if (registering && accountType === 'client' && (!businessType || !city)) {
      setError(french ? 'Choose the business type and city.' : 'اختر نوع النشاط والمدينة.')
      return
    }
    try {
      const path = registering ? '/auth/register' : '/auth/login'
      const result = await api(path, {
        method: 'POST',
        body: JSON.stringify({
          name,
          email: demo ? 'demo@dlww.ma' : email,
          password: demo ? 'Demo123!' : password,
          business_name: businessName,
          business_type: businessType,
          city,
          account_type: accountType,
        }),
      })
      if (
        (accountType === 'worker' && result.user.role !== 'worker') ||
        (accountType === 'client' && result.user.role === 'worker')
      ) {
        setError(
          accountType === 'worker'
            ? french
              ? 'Ce compte est un compte client. Utilisez la page de connexion client.'
              : 'هذا حساب عميل. استخدم صفحة دخول العملاء.'
            : french
              ? 'Ce compte est un compte professionnel. Utilisez la page de connexion professionnelle.'
              : 'هذا حساب مهني. استخدم صفحة دخول المهنيين.',
        )
        return
      }
      onAuthenticated(result.user.role, result.user.name)
      navigate(result.user.role === 'worker' ? '/app/worker' : '/app/dashboard')
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : ''
      const offline = /failed to fetch|networkerror|fetch failed/i.test(message)
      setError(
        offline
          ? french
            ? 'Impossible de joindre le serveur. Démarrez-le avec « npm run server », puis réessayez.'
            : 'تعذر الاتصال بخادم التطبيق. شغّله بالأمر npm run server ثم أعد المحاولة.'
          : translateText(
              message || 'تعذر تسجيل الدخول أو إنشاء الحساب. تحقق من البيانات ومن تشغيل خادم التطبيق.',
              lang,
            ),
      )
    }
  }

  return (
    <Localized lang={lang}>
      <main className="login-page">
        <div className="login-brand">
          <button className="brand" onClick={() => navigate('/')}>
            <img className="brand-symbol brand-full-logo" src="/watflow-logo.png" alt="WatFlow" />
          </button>
        </div>
        <button className="login-lang" onClick={toggleLang}>
          <Languages size={17} />
          {lang === 'ar' ? 'FR' : 'AR'}
        </button>
        <div className="login-card">
          <div className="login-icon">
            {portalRole === 'worker' ? <BriefcaseBusiness /> : <ShieldCheck />}
          </div>
          <span className="portal-badge">
            {portalRole === 'worker'
              ? french
                ? 'Espace professionnel'
                : 'بوابة المهنيين'
              : french
                ? 'Espace client'
                : 'بوابة العملاء'}
          </span>
          <h1>
            {registering
              ? portalRole === 'worker'
                ? french
                  ? 'Inscription professionnelle'
                  : 'تسجيل مهني جديد'
                : french
                  ? 'Créer un compte client'
                  : 'إنشاء حساب عميل'
              : portalRole === 'worker'
                ? french
                  ? 'Connexion professionnelle'
                  : 'دخول المهنيين'
                : french
                  ? 'Connexion client'
                  : 'دخول العملاء'}
          </h1>
          <p>
            {portalRole === 'worker'
              ? french
                ? 'Gérez votre profil et vos demandes de mission.'
                : 'سجّل الدخول لإدارة ملفك المهني واستقبال طلبات العمل.'
              : french
                ? 'Connectez-vous pour suivre les ressources de votre entreprise et demander un professionnel.'
                : 'سجّل الدخول لمتابعة موارد مؤسستك وطلب عامل مهني.'}
          </p>
          {resetting ? (
            <form
              className="login-form"
              onSubmit={event => {
                event.preventDefault()
                if (resetToken) void submitReset()
                else void requestReset()
              }}
            >
              <label>
                {french ? 'Adresse e-mail' : 'البريد الإلكتروني'}
                <input
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="demo@dlww.ma"
                  required
                />
              </label>
              {resetMessage && (
                <>
                  <p className="service-message success" role="status">
                    {resetMessage}
                  </p>
                  <label>
                    {french ? 'Jeton de réinitialisation' : 'رمز الاستعادة'}
                    <input
                      value={resetToken}
                      onChange={e => setResetToken(e.target.value)}
                      required
                    />
                  </label>
                  <label>
                    {french ? 'Nouveau mot de passe' : 'كلمة المرور الجديدة'}
                    <input
                      type="password"
                      minLength={8}
                      value={newPassword}
                      onChange={e => setNewPassword(e.target.value)}
                      placeholder="••••••••"
                      required
                    />
                  </label>
                </>
              )}
              {error && (
                <div className="form-error" role="alert">
                  {error}
                </div>
              )}
              <button type="submit" className="btn primary login-submit">
                {resetMessage
                  ? french
                    ? 'Mettre à jour le mot de passe'
                    : 'تحديث كلمة المرور'
                  : french
                    ? 'Envoyer le jeton'
                    : 'إرسال رمز الاستعادة'}
              </button>
              <button
                type="button"
                className="btn outline auth-secondary"
                onClick={() => {
                  setResetting(false)
                  setResetMessage('')
                  setError('')
                }}
              >
                {french ? 'Retour à la connexion' : 'العودة لتسجيل الدخول'}
              </button>
            </form>
          ) : (
            <form
              className="login-form"
              onSubmit={event => {
                event.preventDefault()
                void login()
              }}
            >
              {registering && (
                <>
                  <label>
                    {french ? 'Nom complet' : 'الاسم الكامل'}
                    <input value={name} onChange={e => setName(e.target.value)} required />
                  </label>
                  {accountType === 'client' && (
                    <>
                      <label>
                        {french ? 'Entreprise' : 'اسم المؤسسة'}
                        <input value={businessName} onChange={e => setBusinessName(e.target.value)} required />
                      </label>
                      <label>
                        {french ? 'Type d’activité' : 'نوع النشاط'}
                        <select value={businessType} onChange={e => setBusinessType(e.target.value)} required>
                          <option value="">{french ? 'Choisir un type' : 'اختر نوع النشاط'}</option>
                          <option value="تعاونية فلاحية">{french ? 'Coopérative agricole' : 'تعاونية فلاحية'}</option>
                          <option value="ضيعة فلاحية">{french ? 'Petite ferme' : 'ضيعة فلاحية'}</option>
                          <option value="مغسلة">{french ? 'Station de lavage' : 'مغسلة'}</option>
                          <option value="ورشة حرفية">{french ? 'Atelier artisanal' : 'ورشة حرفية'}</option>
                          <option value="محل تجاري">{french ? 'Commerce' : 'محل تجاري'}</option>
                          <option value="نشاط مهني">{french ? 'Autre activité' : 'نشاط آخر'}</option>
                        </select>
                      </label>
                      <label>
                        {french ? 'Ville' : 'المدينة'}
                        <select value={city} onChange={e => setCity(e.target.value)} required>
                          <option value="">{french ? 'Choisir une ville' : 'اختر المدينة'}</option>
                          {cityOptions.map(([value, label]) => (
                            <option key={value} value={value}>
                              {french ? label : value}
                            </option>
                          ))}
                        </select>
                      </label>
                    </>
                  )}
                </>
              )}
              <label>
                {french ? 'Adresse e-mail' : 'البريد الإلكتروني'}
                <input
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="demo@dlww.ma"
                  required
                />
              </label>
              <label>
                {french ? 'Mot de passe' : 'كلمة المرور'}
                <input
                  type="password"
                  minLength={registering ? 8 : 1}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                />
              </label>
              {resetMessage && (
                <p className="service-message success" role="status">
                  {resetMessage}
                </p>
              )}
              {error && (
                <div className="form-error" role="alert">
                  {error}
                </div>
              )}
              <button type="submit" className="btn primary login-submit">
                {registering ? (french ? 'Créer un compte' : 'إنشاء حساب') : french ? 'Se connecter' : 'تسجيل الدخول'}
              </button>
              {!registering && (
                <button
                  type="button"
                  className="portal-switch"
                  onClick={() => {
                    setResetting(true)
                    setResetMessage('')
                    setError('')
                  }}
                >
                  {french ? 'Mot de passe oublié ?' : 'نسيت كلمة المرور؟'}
                </button>
              )}
            </form>
          )}
          {!registering && import.meta.env.DEV && (
            <button type="button" className="btn outline auth-secondary" onClick={() => void login(true)}>
              {french ? 'Accéder à la démo' : 'الدخول للنسخة التجريبية'} <span>demo@dlww.ma · Demo123!</span>
            </button>
          )}
          <button
            type="button"
            className="btn outline auth-secondary"
            onClick={() => {
              setRegistering(!registering)
              setError('')
            }}
          >
            {registering ? (french ? 'J’ai déjà un compte' : 'لدي حساب بالفعل') : french ? 'Créer un compte' : 'إنشاء حساب جديد'}
          </button>
          <button
            type="button"
            className="portal-switch"
            onClick={() => navigate(portalRole === 'worker' ? '/login/client' : '/login/worker')}
          >
            {portalRole === 'worker'
              ? french
                ? 'Vous êtes client ? Accédez à l’espace client'
                : 'هل أنت عميل؟ انتقل إلى بوابة العملاء'
              : french
                ? 'Vous êtes professionnel ? Accédez à l’espace professionnel'
                : 'هل أنت مهني؟ انتقل إلى بوابة المهنيين'}
          </button>
        </div>
      </main>
    </Localized>
  )
}
