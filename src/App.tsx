import { useCallback, useEffect, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Shell } from './components/Shell'
import { translateText } from './i18n'
import { aggregateReadings, api, apiAll, casablancaDateKey, casablancaMidnightUtc, mapEquipment, shiftDateKey } from './lib/api'
import { LandingPage } from './pages/LandingPage'
import { LoginPage } from './pages/LoginPage'
import type { AccountRole, Equipment, Lang, Mode, WeekPoint } from './types'

function App() {
  const [lang, setLang] = useState<Lang>(() => (localStorage.getItem('dlww-lang') === 'fr' ? 'fr' : 'ar'))
  const [authenticated, setAuthenticated] = useState(() => Boolean(localStorage.getItem('dlww-session-active')))
  const [accountRole, setAccountRole] = useState<AccountRole>(() => {
    const stored = localStorage.getItem('dlww-role')
    return stored === 'worker' || stored === 'admin' ? stored : 'owner'
  })
  const [userName, setUserName] = useState('')
  const [serverOnline, setServerOnline] = useState(false)
  const [mode, setMode] = useState<Mode>('normal')
  const [running, setRunning] = useState(false)
  const [simulationMinutes, setSimulationMinutes] = useState(0)
  const [equipment, setEquipment] = useState<Equipment[]>([])
  const [chartWeek, setChartWeek] = useState<WeekPoint[]>([])
  const [dataSource, setDataSource] = useState<'live' | 'simulation' | 'empty'>('empty')
  const [resolved, setResolved] = useState(false)
  const [waterTariff, setWaterTariff] = useState(8.5)
  const [electricTariff, setElectricTariff] = useState(1.6)
  const [currency, setCurrency] = useState('DH')
  const [mobileOpen, setMobileOpen] = useState(false)
  const [activeAlertId, setActiveAlertId] = useState<number | null>(null)
  const [simulationError, setSimulationError] = useState('')
  const [simulationSaving, setSimulationSaving] = useState(false)

  useEffect(() => {
    localStorage.removeItem('dlww-token')
  }, [])

  useEffect(() => {
    document.documentElement.lang = lang === 'fr' ? 'fr' : 'ar'
    document.documentElement.dir = lang === 'fr' ? 'ltr' : 'rtl'
  }, [lang])

  useEffect(() => {
    if (!authenticated || localStorage.getItem('dlww-lang')) return
    api('/settings')
      .then((row: any) => {
        if (row?.language === 'ar' || row?.language === 'fr') {
          setLang(row.language)
          localStorage.setItem('dlww-lang', row.language)
        }
      })
      .catch(() => {})
  }, [authenticated])

  useEffect(() => {
    if (!authenticated) return
    api('/auth/me')
      .then((session: any) => {
        if (['admin', 'owner', 'worker'].includes(session.role)) {
          setAccountRole(session.role)
          localStorage.setItem('dlww-role', session.role)
        }
        if (typeof session.name === 'string') setUserName(session.name)
      })
      .catch(() => {})
  }, [authenticated])

  useEffect(() => {
    if (!authenticated) return
    let alive = true
    const check = () =>
      api('/auth/me')
        .then(() => {
          if (alive) setServerOnline(true)
        })
        .catch(() => {
          if (alive) setServerOnline(false)
        })
    check()
    const timer = window.setInterval(check, 15000)
    return () => {
      alive = false
      window.clearInterval(timer)
    }
  }, [authenticated])

  useEffect(() => {
    if (!authenticated || accountRole === 'worker') return
    let alive = true
    api('/equipment')
      .then((rows: any[]) => {
        if (alive) setEquipment(rows.map(mapEquipment))
      })
      .catch(() => {})
    const today = casablancaDateKey(new Date())
    const from = casablancaMidnightUtc(shiftDateKey(today, -6))
    const before = casablancaMidnightUtc(shiftDateKey(today, 1))
    apiAll(`/consumption?source=active&from=${encodeURIComponent(from)}&before=${encodeURIComponent(before)}`)
      .then((rows: any[]) => {
        if (!alive) return
        const totals = aggregateReadings(rows)
        setChartWeek(totals)
        setDataSource(rows.length ? (Number(rows[0].simulation_flag) === 1 ? 'simulation' : 'live') : 'empty')
      })
      .catch(() => { if (alive) setDataSource('empty') })
    return () => {
      alive = false
    }
  }, [authenticated, accountRole])

  useEffect(() => {
    if (!running || mode === 'normal') return
    const timer = window.setInterval(() => setSimulationMinutes(value => value + 1), 60000)
    return () => window.clearInterval(timer)
  }, [running, mode])

  const waterFlow = mode === 'water' ? 10 : 2
  const waterWasted = mode === 'water' ? 8 * simulationMinutes : 0
  const electricWaste = mode === 'electric' ? 0.09 * simulationMinutes : 0
  const waterLossCost = (waterWasted / 1000) * waterTariff
  const electricLossCost = electricWaste * electricTariff
  const totalLoss = waterLossCost + electricLossCost

  const simulatedWeek = chartWeek.map((d, i) => ({
    ...d,
    water: mode === 'water' && i === chartWeek.length - 1 ? d.water + waterWasted / 1000 : d.water,
    electric: mode === 'electric' && i === chartWeek.length - 1 ? d.electric + electricWaste : d.electric,
    day: translateText(d.day, lang),
  }))

  const toggleLang = () =>
    setLang(current => {
      const next = current === 'ar' ? 'fr' : 'ar'
      localStorage.setItem('dlww-lang', next)
      return next
    })

  const findTargetEquipment = (targetMode: Mode) => {
    const resourceHint = targetMode === 'water' ? 'ماء' : 'كهرباء'
    return (
      equipment.find(item => /مضخة|pump|pompe/i.test(item.name)) ||
      equipment.find(item => item.resource.includes(resourceHint)) ||
      equipment[0]
    )
  }

  const resolveProblem = async () => {
    setSimulationError('')
    if (activeAlertId) {
      setSimulationSaving(true)
      try {
        await api('/simulation/interventions', {
          method: 'POST',
          body: JSON.stringify({
            alert_id: activeAlertId,
            duration_minutes: simulationMinutes,
            water_m3: waterWasted / 1000,
            electricity_kwh: electricWaste,
            estimated_loss: totalLoss,
          }),
        })
        window.dispatchEvent(new Event('dlww-alerts-updated'))
      } catch (error) {
        setSimulationError(translateText(error instanceof Error ? error.message : 'تعذر حفظ نتيجة الإصلاح', lang))
        setSimulationSaving(false)
        return
      }
      setSimulationSaving(false)
    }
    setMode('normal')
    setResolved(true)
    setRunning(false)
    setSimulationMinutes(0)
    setActiveAlertId(null)
  }

  const startScenario = async (nextMode: Mode) => {
    setSimulationError('')
    if (nextMode === 'normal') {
      await resolveProblem()
      return
    }
    setSimulationSaving(true)
    setMode(nextMode)
    setResolved(false)
    setRunning(true)
    setSimulationMinutes(0)
    const target = findTargetEquipment(nextMode)
    const water = nextMode === 'water'
    try {
      const alert = await api('/alerts', {
        method: 'POST',
        body: JSON.stringify({
          equipment_id: target?.id,
          alert_type: water ? 'water_leak' : 'electric_waste',
          severity: water ? 'مرتفع' : 'متوسط',
          description: water
            ? 'ارتفاع تدفق المياه من 2 إلى 10 لتر/دقيقة لمدة 30 دقيقة.'
            : 'تشغيل المضخة خارج أوقات العمل، باستهلاك إضافي 2.7 kWh.',
          estimated_loss: water ? ((8 * 30) / 1000) * waterTariff : 2.7 * electricTariff,
          simulation_flag: 1,
        }),
      })
      setActiveAlertId(alert.id)
      window.dispatchEvent(new Event('dlww-alerts-updated'))
      if (target) {
        // Simulation state is visual-only and must not mutate live equipment records.
      }
    } catch {
      setSimulationError(translateText('تعذر حفظ بيانات سيناريو المحاكاة. تحقق من الاتصال بالخادم ثم أعد المحاولة.', lang))
    } finally {
      setSimulationSaving(false)
    }
  }

  const handleAuthenticated = (role: AccountRole, name?: string) => {
    setAccountRole(role)
    localStorage.setItem('dlww-role', role)
    localStorage.setItem('dlww-session-active', 'true')
    if (name) setUserName(name)
    setAuthenticated(true)
  }

  const clearSession = useCallback(() => {
    localStorage.removeItem('dlww-token')
    localStorage.removeItem('dlww-session-active')
    localStorage.removeItem('dlww-role')
    setAuthenticated(false)
    setAccountRole('owner')
    setUserName('')
    setServerOnline(false)
    setMode('normal')
    setRunning(false)
    setSimulationMinutes(0)
    setActiveAlertId(null)
  }, [])

  const handleLogout = useCallback(() => {
    void api('/auth/logout', { method: 'POST' }).catch(() => {})
    clearSession()
  }, [clearSession])

  useEffect(() => {
    const onUnauthorized = () => clearSession()
    window.addEventListener('dlww-unauthorized', onUnauthorized)
    return () => window.removeEventListener('dlww-unauthorized', onUnauthorized)
  }, [clearSession])

  return (
    <BrowserRouter>
      <div className={lang === 'ar' ? 'app rtl' : 'app ltr'} dir={lang === 'ar' ? 'rtl' : 'ltr'}>
        <Routes>
          <Route path="/" element={<LandingPage lang={lang} toggleLang={toggleLang} />} />
          <Route path="/login" element={<Navigate to="/login/client" replace />} />
          <Route
            path="/login/client"
            element={
              <LoginPage portalRole="client" lang={lang} toggleLang={toggleLang} onAuthenticated={handleAuthenticated} />
            }
          />
          <Route
            path="/login/worker"
            element={
              <LoginPage portalRole="worker" lang={lang} toggleLang={toggleLang} onAuthenticated={handleAuthenticated} />
            }
          />
          <Route
            path="/app/*"
            element={
              authenticated ? (
                <Shell
                  lang={lang}
                  toggleLang={toggleLang}
                  role={accountRole}
                  userName={userName}
                  mode={mode}
                  running={running}
                  setRunning={setRunning}
                  setMode={setMode}
                  equipment={equipment}
                  setEquipment={setEquipment}
                  resolved={resolved}
                  simulationError={simulationError}
                  simulationSaving={simulationSaving}
                  waterFlow={waterFlow}
                  waterWasted={waterWasted}
                  electricWaste={electricWaste}
                  simulationMinutes={simulationMinutes}
                  waterLossCost={waterLossCost}
                  electricLossCost={electricLossCost}
                  totalLoss={totalLoss}
                  simulatedWeek={simulatedWeek}
                  resolveProblem={resolveProblem}
                  startScenario={startScenario}
                  waterTariff={waterTariff}
                  electricTariff={electricTariff}
                  setWaterTariff={setWaterTariff}
                  setElectricTariff={setElectricTariff}
                  currency={currency}
                  setCurrency={setCurrency}
                  mobileOpen={mobileOpen}
                  setMobileOpen={setMobileOpen}
                  serverOnline={serverOnline}
                  dataSource={dataSource}
                  onLogout={handleLogout}
                />
              ) : (
                <Navigate to="/login" replace />
              )
            }
          />
        </Routes>
      </div>
    </BrowserRouter>
  )
}

export default App
