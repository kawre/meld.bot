import { useState } from 'react'
import { t } from '../i18n'
import type { Attachment } from '../types'
import { PdfCard } from './PdfCard'
import { PictureLightbox } from './Pictures'
import { Press } from '../ui/Press'
import { Round } from '../ui/Round'

export function Files({ files, onRemove }: { files: Attachment[]; onRemove?(index: number): void }) {
  const [open, setOpen] = useState<number | null>(null)
  const images = files.filter((file) => file.kind === 'image')
  return (
    <>
      <ul className="files">
        {files.map((file, index) => {
          const imageIndex = file.kind === 'image' ? images.indexOf(file) : -1
          return (
            <li key={index} className={file.kind}>
              {file.kind === 'image' ? (
                onRemove ? (
                  <img src={file.data} alt={file.name} />
                ) : (
                  <Press className="file-image-press" title={t('Enlarge the view')} onPress={() => setOpen(imageIndex)}>
                    <img src={file.data} alt={file.name} />
                  </Press>
                )
              ) : file.kind === 'pdf' || file.pending ? (
                <PdfCard file={file} />
              ) : (
                <span>{file.name}</span>
              )}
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
          )
        })}
      </ul>
      {open !== null && images.length > 0 && (
        <PictureLightbox files={images} index={Math.min(open, images.length - 1)} onChange={setOpen} onClose={() => setOpen(null)} />
      )}
    </>
  )
}
