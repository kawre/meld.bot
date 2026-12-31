import { t } from '../i18n/index.ts'
import type { Notice } from '../types.ts'

export type Words = Record<Notice['kind'], string>

export const noticeLevels = [
  { all: false, label: 'Important' },
  { all: true, label: 'All' },
] as const
export const noticeLevelsNote = 'Important leaves out confirmations and small steps, as Meld Bot sees them. Questions, requests and errors always arrive.'

export const noticeWords = (): Words => ({
  reply: t('New reply'),
  failed: t('The reply could not be finished'),
  question: t('Asks you a question'),
  permission: t('Waits for your permission'),
  token: t('Asks for a token or a password'),
})
