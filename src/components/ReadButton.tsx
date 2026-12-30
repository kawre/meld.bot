import { createContext, useContext } from 'react'
import { t } from '../i18n'
import { speak } from '../lib/api'
import { reader, useReadingOf } from '../lib/speech'
import { webPlayer } from '../lib/webPlayer'
import { Press } from '../ui/Press'
import { Round } from '../ui/Round'
import { Spinner } from '../ui/Spinner'

/** Whether the server has a service that reads aloud. */
export const ServerVoice = createContext(false)

export function ReadButton({ id, text }: { id: string; text: string }) {
  const service = useContext(ServerVoice)
  const reading = useReadingOf(id)
  const start = () => void reader.start(id, text, webPlayer, service ? speak : undefined)
  if (reading?.state === 'failed') return <Round icon="warning" label={t('Read aloud again')} hint={reading.problem} onPress={start} />
  if (!reading) return <Round icon="speaker" label={t('Read aloud')} onPress={start} />
  if (reading.state === 'playing') return <Round className="reading" icon="stop" label={t('Stop reading')} onPress={reader.stop} />
  // Unlike a busy button, this one still takes a press that gives up waiting.
  return (
    <Press className="ui-round reading" data-kind="plain" data-size="medium" aria-busy label={t('Stop reading')} title={t('Preparing the voice…')} onPress={reader.stop}>
      <Spinner />
    </Press>
  )
}
