import { Alert } from 'react-native'
import { fromServer, t } from '../../src/i18n'
import type { ChatJob, Status } from '../../src/types'
import { useConversations } from './chats'
import { OwnModel } from './OwnModel'

export function ChatModel({ chat, status }: { chat?: string; status: Status }) {
  const { active, chats, job: fresh, setJob, canSetJob, mirror } = useConversations()
  if (!canSetJob || (!chat && active)) return null
  const apply = (next: ChatJob | null) => {
    if (!chat) return setJob(next)
    mirror.pickModel(chat, next).catch((error: Error) => Alert.alert(t('Something went wrong'), fromServer(error.message)))
  }
  return <OwnModel status={status} chosen={chat ? chats.find(({ id }) => id === chat)?.job : fresh} title={t('Model in this chat')} note={t('Applies from the next reply. The chat and the memory stay.')} apply={apply} />
}
