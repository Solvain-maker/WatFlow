import { useEffect, useState, type FormEvent } from 'react'
import { Localized } from '../Localized'
import { Copy, Cpu, Gauge, Plus, RefreshCw, Search, Trash2, X } from 'lucide-react'
import { PageTitle } from '../components/PageTitle'
import { translateText } from '../i18n'
import { api, mapEquipment } from '../lib/api'
import type { Equipment, ShellProps } from '../types'

type DeviceRow = {
  id: number
  equipment_id: number
  equipment_name: string
  name: string
  token_prefix: string
  last_seen_at: string | null
  firmware_version?: string
  signal_rssi?: number | null
  last_error?: string
  last_error_at?: string | null
  created_at: string
}

export function EquipmentPage(props: ShellProps) {
  const [editing, setEditing] = useState<Equipment | null>(null)
  const [show, setShow] = useState(false)
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [devices, setDevices] = useState<DeviceRow[]>([])
  const [deviceName, setDeviceName] = useState('')
  const [deviceEquipmentId, setDeviceEquipmentId] = useState<string>('')
  const [deviceBusy, setDeviceBusy] = useState(false)
  const [rotatingDeviceId, setRotatingDeviceId] = useState<number | null>(null)
  const [deviceError, setDeviceError] = useState('')
  const [createdToken, setCreatedToken] = useState<string | null>(null)
  const [tokenPurpose, setTokenPurpose] = useState<'created' | 'rotated'>('created')
  const [copiedToken, setCopiedToken] = useState(false)
  const [equipmentError, setEquipmentError] = useState('')
  const [equipmentSaving, setEquipmentSaving] = useState(false)
  const [removingEquipmentId, setRemovingEquipmentId] = useState<number | null>(null)
  const [revokingDeviceId, setRevokingDeviceId] = useState<number | null>(null)
  const [resourceChoice, setResourceChoice] = useState('ماء')

  useEffect(() => {
    let alive = true
    api('/devices')
      .then((rows: DeviceRow[]) => {
        if (alive) setDevices(rows)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])

  const selectedEquipmentId =
    deviceEquipmentId || (props.equipment.length > 0 ? String(props.equipment[0].id) : '')

  const visibleEquipment = props.equipment.filter(
    item =>
      (item.name.toLocaleLowerCase().includes(query.toLocaleLowerCase()) ||
        item.type.toLocaleLowerCase().includes(query.toLocaleLowerCase())) &&
      (statusFilter === 'all' || item.status === statusFilter),
  )

  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    const selectedResource = String(fd.get('resource'))
    const combinedResource = selectedResource.includes('ماء') && selectedResource.includes('كهرباء')
    const normal = Number(fd.get('normal') || 0)
    const threshold = Number(fd.get('threshold') || 0)
    const item = {
      name: String(fd.get('name')),
      type: String(fd.get('type')),
      location: String(fd.get('location')),
      resource: selectedResource,
      normal: combinedResource ? 0 : normal,
      threshold: combinedResource ? 0 : threshold,
      normal_water_rate: combinedResource ? Number(fd.get('normal_water_rate') || 0) : selectedResource.includes('ماء') ? normal : null,
      threshold_water_rate: combinedResource ? Number(fd.get('threshold_water_rate') || 0) : selectedResource.includes('ماء') ? threshold : null,
      normal_electric_rate: combinedResource ? Number(fd.get('normal_electric_rate') || 0) : selectedResource.includes('كهرباء') ? normal : null,
      threshold_electric_rate: combinedResource ? Number(fd.get('threshold_electric_rate') || 0) : selectedResource.includes('كهرباء') ? threshold : null,
      status: editing?.status || 'normal',
    }
    setEquipmentSaving(true)
    try {
      setEquipmentError('')
      const row = await api(editing ? `/equipment/${editing.id}` : '/equipment', {
        method: editing ? 'PUT' : 'POST',
        body: JSON.stringify(item),
      })
      const saved = mapEquipment(row)
      props.setEquipment(
        editing ? props.equipment.map(x => (x.id === saved.id ? saved : x)) : [...props.equipment, saved],
      )
      setShow(false)
      setEditing(null)
    } catch (error) {
      setEquipmentError(translateText(error instanceof Error ? error.message : 'تعذر حفظ المعدة. تأكد من تشغيل خادم البيانات.', props.lang))
    } finally {
      setEquipmentSaving(false)
    }
  }

  const remove = async (id: number) => {
    if (removingEquipmentId !== null) return
    setRemovingEquipmentId(id)
    try {
      setEquipmentError('')
      await api(`/equipment/${id}`, { method: 'DELETE' })
      props.setEquipment(props.equipment.filter(x => x.id !== id))
      setDevices(current => current.filter(d => d.equipment_id !== id))
    } catch (error) {
      setEquipmentError(translateText(error instanceof Error ? error.message : 'تعذر حذف المعدة. تأكد من تشغيل خادم البيانات.', props.lang))
    } finally {
      setRemovingEquipmentId(null)
    }
  }

  const registerDevice = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!selectedEquipmentId) return
    setDeviceBusy(true)
    setDeviceError('')
    setCreatedToken(null)
    setCopiedToken(false)
    try {
      const created = await api('/devices', {
        method: 'POST',
        body: JSON.stringify({
          equipment_id: Number(selectedEquipmentId),
          name: deviceName,
        }),
      })
      setDevices(current => [created, ...current])
      setCreatedToken(created.token)
      setTokenPurpose('created')
      setDeviceName('')
    } catch (error) {
      setDeviceError(
        translateText(error instanceof Error ? error.message : 'تعذر تسجيل الجهاز', props.lang),
      )
    } finally {
      setDeviceBusy(false)
    }
  }

  const rotateDeviceToken = async (device: DeviceRow) => {
    setRotatingDeviceId(device.id)
    setDeviceError('')
    setCreatedToken(null)
    setCopiedToken(false)
    try {
      const rotated = await api(`/devices/${device.id}/rotate-token`, { method: 'POST' })
      const { token, ...publicDevice } = rotated
      setDevices(current => current.map(row => row.id === device.id ? publicDevice : row))
      setCreatedToken(token)
      setTokenPurpose('rotated')
    } catch (error) {
      setDeviceError(translateText(error instanceof Error ? error.message : 'تعذر تدوير رمز الجهاز', props.lang))
    } finally {
      setRotatingDeviceId(null)
    }
  }

  const revokeDevice = async (id: number) => {
    if (revokingDeviceId !== null) return
    setRevokingDeviceId(id)
    try {
      await api(`/devices/${id}`, { method: 'DELETE' })
      setDevices(current => current.filter(d => d.id !== id))
    } catch (error) {
      setDeviceError(
        translateText(error instanceof Error ? error.message : 'تعذر حذف الجهاز', props.lang),
      )
    } finally {
      setRevokingDeviceId(null)
    }
  }

  const copyToken = async () => {
    if (!createdToken || !navigator.clipboard) return
    try {
      await navigator.clipboard.writeText(createdToken)
      setCopiedToken(true)
    } catch {
      /* Clipboard may be unavailable in restricted contexts. */
    }
  }

  return (
    <Localized lang={props.lang}>
    <>
      <PageTitle
        title="إدارة المعدات"
        subtitle="إضافة ومتابعة أجهزة الاستهلاك في المؤسسة"
        action={
          <button
            className="btn primary"
            onClick={() => {
              setEditing(null)
              setResourceChoice('ماء')
              setShow(true)
            }}
          >
            <Plus size={18} />
            إضافة معدة
          </button>
        }
        lang={props.lang}
        source="application"
      />

      <div className="equipment-toolbar">
        <div className="search-box">
          <Search size={18} />
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder="البحث عن معدة..." />
        </div>
        <select className="filter-btn" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
          <option value="all">جميع الحالات</option>
          <option value="normal">طبيعي</option>
          <option value="warning">تحذير</option>
          <option value="danger">خطر</option>
          <option value="offline">غير متصل</option>
        </select>
      </div>

      {equipmentError && (
        <p className="service-message error" role="alert">
          {equipmentError}
        </p>
      )}

      <div className="equipment-table">
        <div className="table-head">
          <span>المعدة</span>
          <span>الموقع</span>
          <span>المورد</span>
          <span>المعدل الطبيعي</span>
          <span>الحالة</span>
          <span />
        </div>
        {visibleEquipment.map(item => (
          <div className="table-row" key={item.id}>
            <div className="equipment-name">
              <span className="equipment-icon">
                <Gauge />
              </span>
              <div>
                <strong>{item.name}</strong>
                <small>{item.type}</small>
                <small>
                  {item.lastReadingAt ? (
                    <>
                      {props.lang === 'fr' ? 'Dernière lecture' : 'آخر قراءة'}:{' '}
                      <bdi dir="ltr">{new Date(item.lastReadingAt).toLocaleString(props.lang === 'fr' ? 'fr-FR' : 'ar-MA', { timeZone: 'Africa/Casablanca' })}</bdi>
                      {' · '}{props.lang === 'fr'
                        ? item.lastReadingSimulationFlag === 1 ? 'Simulation' : 'Lecture réelle'
                        : item.lastReadingSimulationFlag === 1 ? 'محاكاة' : 'قراءة فعلية'}
                    </>
                  ) : props.lang === 'fr' ? 'Aucune lecture pour le moment' : 'لا توجد قراءة بعد'}
                </small>
              </div>
            </div>
            <span>{item.location}</span>
            <span>
              <b className={item.resource.includes('ماء') ? 'resource water' : 'resource electric'}>{item.resource}</b>
            </span>
            <span>
              {item.resource.includes('ماء') && <span>{item.normalWaterRate ?? item.normal} m³/min</span>}
              {item.resource.includes('ماء') && item.resource.includes('كهرباء') && <br />}
              {item.resource.includes('كهرباء') && <span>{item.normalElectricRate ?? item.normal} kWh/min</span>}
            </span>
            <span>
              <b className={`status-badge ${item.status}`}>
                {item.status === 'normal'
                  ? 'طبيعي'
                  : item.status === 'warning'
                    ? 'تحذير'
                    : item.status === 'danger'
                      ? 'خطر'
                      : 'غير متصل'}
              </b>
            </span>
            <span className="row-actions">
              <button
                type="button"
                disabled={equipmentSaving || removingEquipmentId !== null}
                aria-label={props.lang === 'ar' ? `تعديل ${item.name}` : `Modifier ${item.name}`}
                onClick={() => {
                  setEditing(item)
                  setResourceChoice(item.resource)
                  setShow(true)
                }}
              >
                تعديل
              </button>
              <button
                type="button"
                disabled={equipmentSaving || removingEquipmentId !== null}
                aria-label={props.lang === 'ar' ? `حذف ${item.name}` : `Supprimer ${item.name}`}
                onClick={() => remove(item.id)}
              >
                <Trash2 size={16} />
              </button>
            </span>
          </div>
        ))}
      </div>

      {show && (
        <div className="modal-backdrop">
          <form
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="equipment-dialog-title"
            onSubmit={save}
          >
            <div className="modal-head">
              <h3 id="equipment-dialog-title">{editing ? 'تعديل المعدة' : 'إضافة معدة جديدة'}</h3>
              <button type="button" aria-label="إغلاق" onClick={() => setShow(false)}>
                <X />
              </button>
            </div>
            <div className="form-grid">
              <label>
                اسم المعدة
                <input name="name" defaultValue={editing?.name} maxLength={120} required />
              </label>
              <label>
                النوع
                <input name="type" defaultValue={editing?.type} maxLength={80} required />
              </label>
              <label>
                الموقع
                <input name="location" defaultValue={editing?.location} maxLength={120} required />
              </label>
              <label>
                المورد
                <select name="resource" value={resourceChoice} onChange={event => setResourceChoice(event.target.value)}>
                  <option>ماء</option>
                  <option>كهرباء</option>
                  <option>كهرباء وماء</option>
                </select>
              </label>
              {resourceChoice.includes('ماء') && resourceChoice.includes('كهرباء') ? (
                <>
                  <label>
                    معدل الماء الطبيعي (m³/min)
                    <input name="normal_water_rate" type="number" min="0" step="0.001" defaultValue={editing?.normalWaterRate ?? editing?.normal ?? 0} required />
                  </label>
                  <label>
                    حد الماء (m³/min; 0 يستخدم حد المؤسسة)
                    <input name="threshold_water_rate" type="number" min="0" step="0.001" defaultValue={editing?.thresholdWaterRate ?? editing?.threshold ?? 0} required />
                  </label>
                  <label>
                    معدل الكهرباء الطبيعي (kWh/min)
                    <input name="normal_electric_rate" type="number" min="0" step="0.001" defaultValue={editing?.normalElectricRate ?? editing?.normal ?? 0} required />
                  </label>
                  <label>
                    حد الكهرباء (kWh/min; 0 يستخدم حد المؤسسة)
                    <input name="threshold_electric_rate" type="number" min="0" step="0.001" defaultValue={editing?.thresholdElectricRate ?? editing?.threshold ?? 0} required />
                  </label>
                </>
              ) : (
                <>
                  <label>
                    {resourceChoice.includes('ماء') ? 'معدل الماء الطبيعي (m³/min)' : 'معدل الكهرباء الطبيعي (kWh/min)'}
                    <input name="normal" type="number" min="0" step="0.001" defaultValue={editing?.normal || 0} required />
                  </label>
                  <label>
                    {resourceChoice.includes('ماء') ? 'حد الماء (m³/min; 0 يستخدم حد المؤسسة)' : 'حد الكهرباء (kWh/min; 0 يستخدم حد المؤسسة)'}
                    <input name="threshold" type="number" min="0" step="0.001" defaultValue={editing?.threshold || 0} required />
                  </label>
                </>
              )}
            </div>
            <button disabled={equipmentSaving} className="btn primary modal-submit">{equipmentSaving ? 'جارٍ الحفظ...' : 'حفظ المعدة'}</button>
          </form>
        </div>
      )}

      <section className="panel" style={{ marginTop: '1.5rem' }}>
        <div className="panel-head">
          <div>
            <h3>أجهزة القياس المتصلة</h3>
            <p>اربط وحدة ESP32 أو الحساسات بمعدة محددة لإرسال القراءات الفعلية وتوليد التنبيهات تلقائياً.</p>
          </div>
          <Cpu size={20} />
        </div>

        <form className="form-grid" onSubmit={registerDevice} style={{ marginTop: '1rem' }}>
          <label>
            اسم الجهاز أو الحساس
            <input
              value={deviceName}
              onChange={e => setDeviceName(e.target.value)}
              placeholder="مثال: ESP32-Pump-01"
              maxLength={100}
              required
            />
          </label>
          <label>
            المعدة المرتبطة
            <select
              value={selectedEquipmentId}
              onChange={e => setDeviceEquipmentId(e.target.value)}
              disabled={props.equipment.length === 0}
            >
              {props.equipment.map(item => (
                <option key={item.id} value={item.id}>
                  <bdi>{item.name}</bdi>
                </option>
              ))}
            </select>
          </label>
          <div style={{ display: 'flex', alignItems: 'flex-end' }}>
            <button type="submit" className="btn primary" disabled={deviceBusy || props.equipment.length === 0}>
              <Plus size={16} />
              تسجيل جهاز جديد
            </button>
          </div>
        </form>

        {deviceError && (
          <p className="service-message error" role="alert" style={{ marginTop: '0.75rem' }}>
            {deviceError}
          </p>
        )}

        {createdToken && (
          <div className="service-message success" style={{ marginTop: '0.75rem' }}>
            <p>
              <strong>{tokenPurpose === 'rotated' ? 'تم تدوير رمز الجهاز (يظهر مرة واحدة فقط؛ أوقف استخدام الرمز السابق):' : 'تم إنشاء رمز الجهاز (يظهر مرة واحدة فقط):'}</strong>
            </p>
            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap', marginTop: '0.35rem' }}>
              <code dir="ltr">{createdToken}</code>
              <button type="button" className="btn outline" onClick={copyToken}>
                <Copy size={14} />
                {copiedToken ? 'تم النسخ' : 'نسخ الرمز'}
              </button>
            </div>
          </div>
        )}

        <div className="equipment-table" style={{ marginTop: '1rem' }}>
          <div className="table-head">
            <span>الجهاز</span>
            <span>المعدة</span>
            <span>بادئة الرمز</span>
            <span>آخر اتصال</span>
            <span />
          </div>
          {devices.length === 0 ? (
            <div className="table-row">
              <span>لا توجد أجهزة مسجلة بعد.</span>
            </div>
          ) : (
            devices.map(device => (
              <div className="table-row" key={device.id}>
                <strong translate="no">{device.name}</strong>
                <span>{device.equipment_name}</span>
                <span>
                  <code dir="ltr">{device.token_prefix}...</code>
                </span>
                <span>
                  {device.last_seen_at
                    ? new Date(device.last_seen_at).toLocaleString(props.lang === 'fr' ? 'fr-FR' : 'ar-MA', {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      })
                    : 'لم يرسل قراءات بعد'}
                  {device.firmware_version && <small dir="ltr">{props.lang === 'fr' ? 'Firmware' : 'البرنامج'}: {device.firmware_version}</small>}
                  {device.signal_rssi !== null && device.signal_rssi !== undefined && <small dir="ltr">RSSI: {device.signal_rssi} dBm</small>}
                  {device.last_error && <small className="service-message error" dir="ltr" title={device.last_error_at || undefined}>{props.lang === 'fr' ? 'Dernière erreur' : 'آخر خطأ'}: {device.last_error}</small>}
                </span>
                <span className="row-actions">
                  <button
                    type="button"
                    disabled={rotatingDeviceId !== null}
                    aria-label={props.lang === 'ar' ? `تدوير رمز ${device.name}` : `Renouveler le jeton de ${device.name}`}
                    title={props.lang === 'ar' ? 'تدوير الرمز وإلغاء السابق' : 'Renouveler le jeton et révoquer le précédent'}
                    onClick={() => void rotateDeviceToken(device)}
                  >
                    <RefreshCw size={16} />
                  </button>
                  <button
                    type="button"
                    disabled={rotatingDeviceId !== null || revokingDeviceId !== null}
                    aria-label={props.lang === 'ar' ? `حذف ${device.name}` : `Supprimer ${device.name}`}
                    onClick={() => revokeDevice(device.id)}
                  >
                    <Trash2 size={16} />
                  </button>
                </span>
              </div>
            ))
          )}
        </div>
      </section>
    </>
    </Localized>
  )
}
