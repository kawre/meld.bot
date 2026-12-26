import { t } from '../i18n/index.ts'
import type { Notice } from '../types.ts'

export type Words = Record<Notice['kind'], string>

export const noticeWords = (): Words => ({
  reply: t('New reply'),
  failed: t('The reply could not be finished'),
  question: t('Asks you a question'),
  permission: t('Waits for your permission'),
  token: t('Asks for a private token'),
})
