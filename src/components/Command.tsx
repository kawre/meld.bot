import { useEffect, useState } from 'react'
import { t } from '../i18n'
import { Button } from '../ui/Button'

const kindOf = (token: string) =>
  token.startsWith('https://') ? 'url' : token.startsWith('-') ? 'flag' : token === '|' || token.startsWith('<') ? 'mark' : undefined

export function Command({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(timer)
  }, [copied])
  return (
    <div className="command-box">
      <code tabIndex={0}>
        {text.split(/(\s+)/).map((token, index) => <span key={index} data-token={kindOf(token)}>{token}</span>)}
      </code>
      <Button
        kind="soft"
        size="small"
        icon={copied ? 'check' : 'copy'}
        label={copied ? t('Copied') : ''}
        about={copied ? undefined : t('Copy')}
        title={copied ? undefined : t('Copy')}
        onPress={() => void navigator.clipboard?.writeText(text).then(() => setCopied(true), () => {})}
      />
    </div>
  )
}
