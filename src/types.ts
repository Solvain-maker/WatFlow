export type Lang = 'ar' | 'fr'
export type Mode = 'normal' | 'water' | 'electric'
export type AccountRole = 'admin' | 'owner' | 'worker'

export type Equipment = {
  id: number
  name: string
  type: string
  location: string
  resource: string
  normal: number
  threshold: number
  normalWaterRate?: number | null
  thresholdWaterRate?: number | null
  normalElectricRate?: number | null
  thresholdElectricRate?: number | null
  lastReadingAt?: string | null
  lastReadingSimulationFlag?: number | null
  status: 'normal' | 'warning' | 'danger' | 'offline'
}

export type WeekPoint = {
  day: string
  date?: string
  water: number
  electric: number
}

export type ShellProps = {
  lang: Lang
  toggleLang: () => void
  role: AccountRole
  userName: string
  mode: Mode
  running: boolean
  setRunning: (v: boolean) => void
  setMode: (m: Mode) => void
  equipment: Equipment[]
  setEquipment: (v: Equipment[]) => void
  resolved: boolean
  simulationError: string
  simulationSaving: boolean
  waterFlow: number
  waterWasted: number
  simulationMinutes: number
  electricWaste: number
  waterLossCost: number
  electricLossCost: number
  totalLoss: number
  simulatedWeek: WeekPoint[]
  resolveProblem: () => void | Promise<void>
  startScenario: (mode: Mode) => void
  waterTariff: number
  electricTariff: number
  setWaterTariff: (n: number) => void
  setElectricTariff: (n: number) => void
  currency: string
  setCurrency: (currency: string) => void
  mobileOpen: boolean
  setMobileOpen: (v: boolean) => void
  onLogout: () => void
  serverOnline: boolean
  dataSource: 'live' | 'simulation' | 'empty'
}
