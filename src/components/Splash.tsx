import { t } from '../i18n'
import { Button } from '../ui/Button'
import { Spinner } from '../ui/Spinner'

export function Splash({ onReload }: { onReload?(): void }) {
  return (
    <div className="loading splash" data-now>
      <div className="titlebar" />
      <Spinner size="large" />
      <p role="status">{onReload ? t('This is taking longer than usual.') : t('Loading…')}</p>
      {onReload && <Button label={t('Try again')} onPress={onReload} />}
    </div>
  )
}
