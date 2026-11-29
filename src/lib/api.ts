import type { Equipment, WeekPoint } from '../types'

export const formatCasablancaDateTime = (
  value: string | number | Date,
  lang: 'ar' | 'fr',
  options: Intl.DateTimeFormatOptions = { dateStyle: 'short', timeStyle: 'short' },
) => new Intl.DateTimeFormat(lang === 'fr' ? 'fr-FR' : 'ar-MA', {
  timeZone: 'Africa/Casablanca',
  ...options,
}).format(new Date(value))

export const api = async (path: string, init?: RequestInit) => {
  const response = await fetch(`/api${path}`, {
    ...init,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...init?.headers,
    },
  })
  if (response.status === 204) return null
  const body = await response.json().catch(() => null)
  if (!response.ok) {
    if (response.status === 401 && !['/auth/login', '/auth/register', '/auth/forgot-password', '/auth/reset-password'].includes(path)) {
      window.dispatchEvent(new Event('dlww-unauthorized'))
    }
    const unavailable = response.status === 502 || response.status === 503 || response.status === 504
    throw new Error(
      body?.message ||
        (unavailable
          ? 'تعذر الوصول إلى خادم البيانات. شغّله بالأمر npm run server.'
          : `Request failed (${response.status})`),
    )
  }
  return body
}

export const downloadCsv = (filename: string, rows: string[][]) => {
  const quote = (value: string) => `"${value.replaceAll('"', '""')}"`
  const content = rows.map(row => row.map(quote).join(',')).join('\r\n')
  const blob = new Blob(['\uFEFF', content], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export const apiAll = async (path: string, pageSize = 500) => {
  const separator = path.includes('?') ? '&' : '?'
  const rows: any[] = []
  for (let offset = 0; ; offset += pageSize) {
    const page = await api(`${path}${separator}limit=${pageSize}&offset=${offset}`)
    rows.push(...page)
    if (page.length < pageSize) return rows
  }
}

export const casablancaDateKey = (date: Date) => {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'Africa/Casablanca', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date)
  const value = (type: string) => parts.find(part => part.type === type)?.value || '00'
  return `${value('year')}-${value('month')}-${value('day')}`
}

export const shiftDateKey = (key: string, days: number) => {
  const [year, month, day] = key.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day + days))
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`
}

export const casablancaMidnightUtc = (key: string) => {
  const [year, month, day] = key.split('-').map(Number)
  const desired = Date.UTC(year, month - 1, day)
  let guess = desired
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const parts = new Intl.DateTimeFormat('en', {
      timeZone: 'Africa/Casablanca', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date(guess))
    const value = (type: string) => Number(parts.find(part => part.type === type)?.value || 0)
    const localAsUtc = Date.UTC(value('year'), value('month') - 1, value('day'), value('hour'), value('minute'), value('second'))
    guess += desired - localAsUtc
  }
  return new Date(guess).toISOString()
}

export const mapEquipment = (row: any): Equipment => ({
  id: row.id,
  name: row.name,
  type: row.category || row.type,
  location: row.location,
  resource: row.resource_type || row.resource,
  normal: row.normal_consumption ?? row.normal,
  threshold: row.threshold,
  normalWaterRate: row.normal_water_rate ?? null,
  thresholdWaterRate: row.threshold_water_rate ?? null,
  normalElectricRate: row.normal_electric_rate ?? null,
  thresholdElectricRate: row.threshold_electric_rate ?? null,
  lastReadingAt: row.last_reading_at ?? null,
  lastReadingSimulationFlag: row.last_reading_simulation_flag ?? null,
  status: row.status,
})

export const aggregateReadings = (rows: any[]): WeekPoint[] => {
  const totals = new Map<string, { water: number; electric: number }>()
  rows.forEach(row => {
    const key = casablancaDateKey(new Date(row.timestamp))
    const entry = totals.get(key) || { water: 0, electric: 0 }
    if (row.resource_type === 'water') entry.water += Number(row.consumption_value) || 0
    if (row.resource_type === 'electric') entry.electric += Number(row.consumption_value) || 0
    totals.set(key, entry)
  })
  const today = casablancaDateKey(new Date())
  return Array.from({ length: 7 }, (_, index) => {
    const date = shiftDateKey(today, index - 6)
    const day = new Intl.DateTimeFormat('ar-MA', { timeZone: 'Africa/Casablanca', weekday: 'short' }).format(new Date(`${date}T12:00:00Z`))
    return { day, date, ...(totals.get(date) || { water: 0, electric: 0 }) }
  })
}

export const defaultWeek: WeekPoint[] = [
  { day: 'السبت', water: 8.8, electric: 43 },
  { day: 'الأحد', water: 9.4, electric: 46 },
  { day: 'الاثنين', water: 8.1, electric: 42 },
  { day: 'الثلاثاء', water: 11.2, electric: 49 },
  { day: 'الأربعاء', water: 9.7, electric: 45 },
  { day: 'الخميس', water: 10.1, electric: 47 },
  { day: 'الجمعة', water: 9.6, electric: 44 },
]

export const initialEquipment: Equipment[] = [
  { id: 1, name: 'مضخة المياه الرئيسية', type: 'مضخة', location: 'غرفة المضخات', resource: 'كهرباء وماء', normal: 4.5, threshold: 7.2, status: 'normal' },
  { id: 2, name: 'نظام الري', type: 'ري', location: 'المزرعة', resource: 'ماء', normal: 12, threshold: 18, status: 'normal' },
  { id: 3, name: 'خزان المياه', type: 'خزان', location: 'الساحة', resource: 'ماء', normal: 70, threshold: 85, status: 'warning' },
  { id: 4, name: 'إنارة الورشة', type: 'إضاءة', location: 'ورشة العمل', resource: 'كهرباء', normal: 2.1, threshold: 3.5, status: 'normal' },
  { id: 5, name: 'المعدات الفلاحية', type: 'معدات', location: 'المحطة الزراعية', resource: 'كهرباء', normal: 6.4, threshold: 9, status: 'normal' },
]
