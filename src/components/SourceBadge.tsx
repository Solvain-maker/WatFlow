import type { Lang } from '../types'

export type DataSource = 'simulation' | 'live' | 'application' | 'empty'

export function SourceBadge({ lang, source = 'simulation' }: { lang: Lang; source?: DataSource }) {
  return (
    <span className={`source-badge ${source}`} role="status" aria-label={lang === 'ar' ? 'مصدر البيانات' : 'Source des données'}>
      <span aria-hidden="true">●</span>
      {source === 'live'
        ? lang === 'ar' ? 'قراءات فعلية' : 'Mesures réelles'
        : source === 'application'
          ? lang === 'ar' ? 'بيانات التطبيق' : 'Données de l’application'
          : source === 'empty'
            ? lang === 'ar' ? 'لا توجد بيانات' : 'Aucune donnée'
            : lang === 'ar' ? 'بيانات محاكاة' : 'Données simulées'}
    </span>
  )
}
