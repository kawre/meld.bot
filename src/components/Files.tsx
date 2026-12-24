import { t } from '../i18n'
import type { Attachment } from '../types'
import { PdfCard } from './PdfCard'
import { Round } from '../ui/Round'

export function Files({ files, onRemove }: { files: Attachment[]; onRemove?(index: number): void }) {
  return (
    <ul className="files">
      {files.map((file, index) => (
        <li key={index} className={file.kind}>
          {file.kind === 'image' ? <img src={file.data} alt={file.name} /> : file.kind === 'pdf' ? <PdfCard file={file} /> : <span>{file.name}</span>}
          {onRemove && (
            <Round
              kind={file.kind === 'image' ? 'strong' : 'plain'}
              size={file.kind === 'image' ? 'tiny' : 'small'}
              icon="close"
              label={t('Remove file {name}', { name: file.name })}
              onPress={() => onRemove(index)}
            />
          )}
        </li>
      ))}
    </ul>
  )
}
