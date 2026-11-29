import { useEffect, useState } from 'react'
import { Localized } from '../Localized'
import { Droplets, Zap } from 'lucide-react'
import { PageTitle } from '../components/PageTitle'
import { api } from '../lib/api'
import type { ShellProps } from '../types'
import { SourceBadge } from '../components/SourceBadge'

export function RecommendationsPage(props: ShellProps) {
  const [persistedRecs, setPersistedRecs] = useState<any[]>([])

  useEffect(() => {
    let alive = true
    api('/recommendations?source=active')
      .then((rows: any[]) => {
        if (alive) setPersistedRecs(rows)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [props.mode])

  const liveRecs =
    props.mode === 'water'
      ? [
          {
            key: 'live-water',
            title: 'فحص الأنابيب والصنابير',
            cause: `تدفق غير طبيعي مستمر منذ ${props.simulationMinutes} دقيقة.`,
            action: 'افحص المعدة المرتبطة بالتنبيه، ثم استخدم المحاكاة لتسجيل أثر الإصلاح.',
            saving: props.waterLossCost,
            priority: 'عالية',
            icon: Droplets,
            color: 'blue',
          },
        ]
      : props.mode === 'electric'
        ? [
            {
              key: 'live-electric',
              title: 'ضبط جدول تشغيل المضخة',
              cause: 'المضخة تستهلك الكهرباء خارج وقت التشغيل المحدد.',
              action: 'افحص المعدة المرتبطة بالتنبيه، ثم استخدم المحاكاة لتسجيل أثر الإصلاح.',
              saving: props.electricLossCost,
              priority: 'عالية',
              icon: Zap,
              color: 'orange',
            },
          ]
        : []

  const alertRecs =
    liveRecs.length > 0
      ? []
      : persistedRecs.map(rec => ({
          key: `rec-${rec.id}`,
          title: rec.equipment_name
            ? `${rec.alert_type === 'water_leak' ? 'فحص الأنابيب والصنابير' : 'ضبط جدول تشغيل المضخة'} — ${rec.equipment_name}`
            : rec.alert_type === 'water_leak'
              ? 'فحص الأنابيب والصنابير'
              : 'ضبط جدول تشغيل المضخة',
          cause: rec.description,
          action: rec.suggested_action,
          saving: Number(rec.estimated_savings) || 0,
          priority: rec.priority || (rec.severity === 'مرتفع' ? 'عالية' : 'متوسط'),
          icon: rec.alert_type === 'water_leak' ? Droplets : Zap,
          color: rec.alert_type === 'water_leak' ? 'blue' : 'orange',
        }))

  const recs = liveRecs.length ? liveRecs : alertRecs

  return (
    <Localized lang={props.lang}>
    <>
      <PageTitle title="التوصيات الذكية" subtitle="اقتراحات مبنية على قواعد تحليل الاستهلاك" lang={props.lang} source={liveRecs.length ? 'simulation' : persistedRecs.length ? (Number(persistedRecs[0].simulation_flag) === 1 ? 'simulation' : 'live') : 'empty'} />
      {recs.length ? (
        <div className="recommendation-grid">
          {recs.map(r => (
            <article className="recommendation-card" key={r.key}>
              <div className="recommendation-top">
                <div className={`kpi-icon ${r.color}`}>
                  <r.icon />
                </div>
                <span className="priority high">{r.priority}</span>
                <SourceBadge lang={props.lang} source={liveRecs.length ? 'simulation' : Number(persistedRecs.find(row => `rec-${row.id}` === r.key)?.simulation_flag) === 1 ? 'simulation' : persistedRecs.length ? 'live' : 'empty'} />
              </div>
              <h3><bdi translate="no">{r.title}</bdi></h3>
              <div className="cause">
                <span>سبب ظهور التوصية</span>
                <p>{r.cause}</p>
              </div>
              <div className="saving">
                <span>التوفير المالي المحتمل حتى الآن</span>
                <strong>
                  {r.saving.toFixed(2)} {props.currency}
                </strong>
              </div>
              <p>{r.action}</p>
            </article>
          ))}
        </div>
      ) : (
        <article className="panel">
          <h3>لا توجد توصيات عاجلة</h3>
          <p>شغّل سيناريو تسرب المياه أو هدر الكهرباء لتوليد توصية مرتبطة بالقراءات.</p>
        </article>
      )}
    </>
    </Localized>
  )
}
