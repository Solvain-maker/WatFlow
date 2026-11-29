import { cloneElement, isValidElement, type ReactNode } from 'react'
import { translateText, type AppLanguage } from './i18n'

const textAttributes = new Set(['title', 'subtitle', 'placeholder', 'aria-label', 'alt', 'label'])

function localizeNode(node: ReactNode, lang: AppLanguage): ReactNode {
  if (lang === 'ar' || node == null || typeof node === 'boolean') return node
  if (typeof node === 'string') return translateText(node, lang)
  if (Array.isArray(node)) return node.map(child => localizeNode(child, lang))
  if (!isValidElement(node)) return node
  const element = node as React.ReactElement<any>
  if (element.props.translate === 'no') return element
  const props = { ...element.props }
  for (const [key, value] of Object.entries(props)) {
    if (typeof value === 'string' && textAttributes.has(key)) props[key] = translateText(value, lang)
    else if (key !== 'children' && (Array.isArray(value) || isValidElement(value))) props[key] = localizeNode(value as ReactNode, lang)
  }
  const children = localizeNode(element.props.children, lang)
  return Array.isArray(children)
    ? cloneElement(element, props, ...children)
    : cloneElement(element, props, children)
}

export function Localized({ lang, children }: { lang: AppLanguage; children: ReactNode }) {
  return <>{localizeNode(children, lang)}</>
}
