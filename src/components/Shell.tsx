import { useEffect, useState } from 'react'
import { Navigate, NavLink, Route, Routes, useNavigate } from 'react-router-dom'
import {
  Activity,
  BarChart3,
  Bell,
  BriefcaseBusiness,
  Cpu,
  Droplets,
  Languages,
  LayoutDashboard,
  Lightbulb,
  Scale,
  LogOut,
  Menu,
  Printer,
  Settings,
  ShieldCheck,
  X,
  Zap,
} from 'lucide-react'
import { Localized } from '../Localized'
import { api } from '../lib/api'
import { AdminWorkerReviewPage } from '../pages/AdminWorkerReviewPage'
import { AdminServiceDisputesPage } from '../pages/AdminServiceDisputesPage'
import { AlertsPage } from '../pages/AlertsPage'
import { AnalyticsPage } from '../pages/AnalyticsPage'
import { ClientServicePage } from '../pages/ClientServicePage'
import { DashboardPage } from '../pages/DashboardPage'
import { EquipmentPage } from '../pages/EquipmentPage'
import { HardwareOrdersPage } from '../pages/HardwareOrdersPage'
import { PresentationPage } from '../pages/PresentationPage'
import { RecommendationsPage } from '../pages/RecommendationsPage'
import { ResourcePage } from '../pages/ResourcePage'
import { SettingsPage } from '../pages/SettingsPage'
import { SimulationPage } from '../pages/SimulationPage'
import { WorkerDashboardPage } from '../pages/WorkerDashboardPage'
import { NotificationsPage } from '../pages/NotificationsPage'
import type { ShellProps } from '../types'

export function Shell(props: ShellProps) {
  const navigate = useNavigate()
  const [alertCount, setAlertCount] = useState(0)

  useEffect(() => {
    if (props.role === 'worker') return
    let alive = true
    const load = () =>
      api('/alerts')
        .then((rows: any[]) => {
          if (alive) setAlertCount(rows.filter(row => row.status !== 'resolved').length)
        })
        .catch(() => {})
    load()
    const onAlertsUpdated = () => load()
    window.addEventListener('dlww-alerts-updated', onAlertsUpdated)
    const timer = window.setInterval(load, 10000)
    return () => {
      alive = false
      window.removeEventListener('dlww-alerts-updated', onAlertsUpdated)
      window.clearInterval(timer)
    }
  }, [props.role])

  const labels =
    props.lang === 'ar'
      ? {
          dashboard: 'لوحة التحكم',
          water: 'مراقبة المياه',
          electric: 'مراقبة الكهرباء',
          equipment: 'إدارة المعدات',
          alerts: 'التنبيهات',
          analytics: 'التحليلات والتقارير',
          recommendations: 'التوصيات الذكية',
          simulation: 'المحاكاة التجريبية',
          presentation: 'عرض المشروع',
          services: 'طلب خدمة مهنية',
          hardwareOrders: 'تركيب الأجهزة',
          worker: 'لوحة المهني',
          workerReview: 'مراجعة المهنيين',
          disputes: 'إدارة النزاعات',
          settings: 'الإعدادات',
          notifications: 'مركز الإشعارات',
        }
      : {
          dashboard: 'Tableau de bord',
          water: 'Suivi de l’eau',
          electric: 'Suivi électrique',
          equipment: 'Équipements',
          alerts: 'Alertes',
          analytics: 'Analyses et rapports',
          recommendations: 'Recommandations',
          simulation: 'Simulation',
          presentation: 'Présentation',
          services: 'Demander un service',
          hardwareOrders: 'Installation matériel',
          worker: 'Espace professionnel',
          workerReview: 'Vérification des professionnels',
          disputes: 'Gestion des litiges',
          settings: 'Paramètres',
          notifications: 'Centre de notifications',
        }

  const clientNav = [
    ['dashboard', labels.dashboard, LayoutDashboard],
    ['water', labels.water, Droplets],
    ['electric', labels.electric, Zap],
    ['equipment', labels.equipment, Settings],
    ['alerts', labels.alerts, Bell],
    ['analytics', labels.analytics, BarChart3],
    ['recommendations', labels.recommendations, Lightbulb],
    ['hardware-orders', labels.hardwareOrders, Cpu],
    ['services', labels.services, BriefcaseBusiness],
    ['simulation', labels.simulation, Activity],
    ['presentation', labels.presentation, Printer],
    ['settings', labels.settings, Settings],
    ['notifications', labels.notifications, Bell],
  ] as const

  const adminNav = [...clientNav, ['worker-review', labels.workerReview, ShieldCheck] as const, ['disputes', labels.disputes, Scale] as const]
  const nav =
    props.role === 'worker'
      ? ([['worker', labels.worker, BriefcaseBusiness]] as const)
      : props.role === 'admin'
        ? adminNav
        : clientNav

  const monitoringPaths = new Set(['dashboard', 'water', 'electric', 'equipment', 'alerts', 'notifications', 'analytics', 'recommendations'])
  const servicePaths = new Set(['hardware-orders', 'services', 'worker', 'worker-review', 'disputes'])
  const navGroups = props.role === 'worker'
    ? [[labels.worker, nav.filter(([path]) => servicePaths.has(path))] as const]
    : [
        [props.lang === 'ar' ? 'المراقبة والتقارير' : 'Suivi et rapports', nav.filter(([path]) => monitoringPaths.has(path))] as const,
        [props.lang === 'ar' ? 'الخدمات والأجهزة' : 'Services et matériel', nav.filter(([path]) => servicePaths.has(path))] as const,
        [props.lang === 'ar' ? 'التجربة والإعدادات' : 'Démonstration et réglages', nav.filter(([path]) => !monitoringPaths.has(path) && !servicePaths.has(path))] as const,
      ]

  const avatarInitial = (props.userName.trim().charAt(0) || 'م').toUpperCase()

  return (
    <>
      <a className="skip-link" href="#main-content">{props.lang === 'fr' ? 'Aller au contenu principal' : 'تجاوز إلى المحتوى الرئيسي'}</a>
      <div className="dashboard-layout">
        <aside className={props.mobileOpen ? 'sidebar open' : 'sidebar'}>
          <div className="sidebar-brand">
            <img className="sidebar-full-logo" src="/watflow-logo.png" alt="WatFlow" />
            <button
              className="close-menu"
              aria-label={props.lang === 'ar' ? 'إغلاق القائمة' : 'Fermer le menu'}
              onClick={() => props.setMobileOpen(false)}
            >
              <X />
            </button>
          </div>
          <nav>
            {navGroups.map(([groupLabel, groupItems]) => (
              <div className="nav-group" key={groupLabel as string}>
                <span className="nav-group-label">{groupLabel}</span>
                {(groupItems as typeof nav).map(([path, label, Icon]) => (
                  <NavLink key={path} to={`/app/${path}`} onClick={() => props.setMobileOpen(false)}>
                    <Icon size={19} />
                    <span>{label}</span>
                  </NavLink>
                ))}
              </div>
            ))}
          </nav>
          <div className="sidebar-simulation">
            <span className="simulation-dot" />
            {props.lang === 'ar' ? 'بيانات محاكاة تجريبية' : 'Données de simulation'}
          </div>
          <button type="button" className="sidebar-logout" onClick={props.onLogout}>
            <LogOut size={18} />
            <span>{props.lang === 'ar' ? 'تسجيل الخروج' : 'Déconnexion'}</span>
          </button>
        </aside>
        <main className="main-area" id="main-content" tabIndex={-1}>
          <header className="topbar">
            <button
              className="menu-btn"
              aria-label={props.mobileOpen ? 'إغلاق القائمة' : 'فتح القائمة'}
              onClick={() => props.setMobileOpen(!props.mobileOpen)}
            >
              <Menu />
            </button>
            <div className="top-actions">
              <span className={`system-status ${props.serverOnline ? '' : 'offline'}`} role="status">
                <span />
                {props.serverOnline
                  ? props.lang === 'ar'
                    ? 'النظام يعمل'
                    : 'Système actif'
                  : props.lang === 'ar'
                    ? 'الخادم غير متصل'
                    : 'Serveur indisponible'}
              </span>
              <button
                className="language-toggle"
                aria-label={props.lang === 'ar' ? 'Passer au français' : 'Changer en arabe'}
                onClick={props.toggleLang}
              >
                <Languages size={18} />
                <b>{props.lang === 'ar' ? 'FR' : 'AR'}</b>
              </button>
              {props.role !== 'worker' && (
                <button
                  className="icon-btn"
                  aria-label={props.lang === 'ar' ? 'فتح التنبيهات' : 'Ouvrir les alertes'}
                  title={props.lang === 'ar' ? 'التنبيهات' : 'Alertes'}
                  onClick={() => navigate('/app/alerts')}
                >
                  <Bell size={19} />
                  <i>{alertCount}</i>
                </button>
              )}
              <button
                className="avatar"
                aria-label={props.lang === 'ar' ? 'تسجيل الخروج' : 'Déconnexion'}
                title={props.lang === 'ar' ? 'تسجيل الخروج' : 'Déconnexion'}
                onClick={props.onLogout}
              >
                {avatarInitial}
              </button>
            </div>
          </header>
          <div className="page-content" id="main-content">
            <Routes>
              <Route
                path="dashboard"
                element={
                  props.role === 'worker' ? (
                    <Navigate to="/app/worker" replace />
                  ) : (
                    <Localized lang={props.lang}>
                      <DashboardPage {...props} />
                    </Localized>
                  )
                }
              />
              <Route
                path="water"
                element={
                  props.role === 'worker' ? (
                    <Navigate to="/app/worker" replace />
                  ) : (
                    <Localized lang={props.lang}>
                      <ResourcePage {...props} resource="water" />
                    </Localized>
                  )
                }
              />
              <Route
                path="electric"
                element={
                  props.role === 'worker' ? (
                    <Navigate to="/app/worker" replace />
                  ) : (
                    <Localized lang={props.lang}>
                      <ResourcePage {...props} resource="electric" />
                    </Localized>
                  )
                }
              />
              <Route
                path="equipment"
                element={
                  props.role === 'worker' ? (
                    <Navigate to="/app/worker" replace />
                  ) : (
                    <Localized lang={props.lang}>
                      <EquipmentPage {...props} />
                    </Localized>
                  )
                }
              />
              <Route
                path="alerts"
                element={
                  props.role === 'worker' ? (
                    <Navigate to="/app/worker" replace />
                  ) : (
                    <Localized lang={props.lang}>
                      <AlertsPage {...props} />
                    </Localized>
                  )
                }
              />
              <Route
                path="analytics"
                element={
                  props.role === 'worker' ? (
                    <Navigate to="/app/worker" replace />
                  ) : (
                    <Localized lang={props.lang}>
                      <AnalyticsPage {...props} />
                    </Localized>
                  )
                }
              />
              <Route
                path="recommendations"
                element={
                  props.role === 'worker' ? (
                    <Navigate to="/app/worker" replace />
                  ) : (
                    <Localized lang={props.lang}>
                      <RecommendationsPage {...props} />
                    </Localized>
                  )
                }
              />
              <Route
                path="services"
                element={
                  props.role === 'worker' ? (
                    <Navigate to="/app/worker" replace />
                  ) : (
                    <Localized lang={props.lang}>
                      <ClientServicePage {...props} />
                    </Localized>
                  )
                }
              />
              <Route
                path="hardware-orders"
                element={
                  props.role === 'worker' ? (
                    <Navigate to="/app/worker" replace />
                  ) : (
                    <Localized lang={props.lang}>
                      <HardwareOrdersPage {...props} />
                    </Localized>
                  )
                }
              />
              <Route
                path="worker"
                element={
                  props.role === 'worker' ? (
                    <Localized lang={props.lang}>
                      <WorkerDashboardPage {...props} />
                    </Localized>
                  ) : (
                    <Navigate to="/app/dashboard" replace />
                  )
                }
              />
              <Route
                path="worker-review"
                element={
                  props.role === 'admin' ? (
                    <Localized lang={props.lang}>
                      <AdminWorkerReviewPage lang={props.lang} />
                    </Localized>
                  ) : (
                    <Navigate to="/app/dashboard" replace />
                  )
                }
              />
              <Route
                path="disputes"
                element={
                  props.role === 'admin' ? (
                    <Localized lang={props.lang}><AdminServiceDisputesPage lang={props.lang} /></Localized>
                  ) : (
                    <Navigate to="/app/dashboard" replace />
                  )
                }
              />
              <Route
                path="simulation"
                element={
                  props.role === 'worker' ? (
                    <Navigate to="/app/worker" replace />
                  ) : (
                    <Localized lang={props.lang}>
                      <SimulationPage {...props} />
                    </Localized>
                  )
                }
              />
              <Route
                path="presentation"
                element={
                  props.role === 'worker' ? (
                    <Navigate to="/app/worker" replace />
                  ) : (
                    <Localized lang={props.lang}>
                      <PresentationPage {...props} />
                    </Localized>
                  )
                }
              />
              <Route
                path="settings"
                element={
                  props.role === 'worker' ? (
                    <Navigate to="/app/worker" replace />
                  ) : (
                    <Localized lang={props.lang}>
                      <SettingsPage {...props} />
                    </Localized>
                  )
                }
              />
              <Route
                path="notifications"
                element={
                  props.role === 'worker' ? (
                    <Navigate to="/app/worker" replace />
                  ) : (
                    <Localized lang={props.lang}>
                      <NotificationsPage {...props} />
                    </Localized>
                  )
                }
              />
              <Route
                path="*"
                element={<Navigate to={props.role === 'worker' ? '/app/worker' : '/app/dashboard'} replace />}
              />
            </Routes>
          </div>
        </main>
      </div>
    </>
  )
}
