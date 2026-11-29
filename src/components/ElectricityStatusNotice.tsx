import { translateText } from '../i18n'
import type { Lang } from '../types'

export function ElectricityStatusNotice({ lang }: { lang: Lang }) {
  return (
    <aside className="electricity-status-note" role="note" aria-label={translateText('حالة تكامل الكهرباء', lang)}>
      <strong>{translateText('تكامل حساس الكهرباء: مخطط ولم يُعتمد ميدانياً', lang)}</strong>
      <p>
        {translateText(
          'الرسوم والأرقام الكهربائية الحالية توضيحية أو محاكاة ما لم تُعرض قراءة فعلية من مصدر مستقل موثوق. برنامج ESP32 المرفق يقرأ تدفق الماء فقط؛ يلزم اختيار حساس كهربائي مناسب ومعايرته قبل تقديم قياسات كهربائية ميدانية.',
          lang,
        )}
      </p>
    </aside>
  )
}
