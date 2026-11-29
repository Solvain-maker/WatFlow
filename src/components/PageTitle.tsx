import type { ReactNode } from 'react'
import { SourceBadge, type DataSource } from './SourceBadge'
import type { Lang } from '../types'

export function PageTitle({
  title,
  subtitle,
  action,
  lang,
  source,
}: {
  title: string
  subtitle: string
  action?: ReactNode
  lang?: Lang
  source?: DataSource
}) {
  return (
    <div className="page-title">
      <div>
        <h1>{title}</h1>
        <p>{subtitle}</p>
        {lang && source && <SourceBadge lang={lang} source={source} />}
      </div>
      {action}
    </div>
  )
}
