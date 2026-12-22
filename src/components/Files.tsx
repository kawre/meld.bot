import { X } from 'lucide-react'
import type { Attachment } from '../types'

export function Files({ files, onRemove }: { files: Attachment[]; onRemove?(index: number): void }) {
  return (
    <ul className="files">
      {files.map((file, index) => (
        <li key={index} className={file.kind}>
          {file.kind === 'image' ? <img src={file.data} alt={file.name} /> : <span>{file.name}</span>}
          {onRemove && (
            <button type="button" aria-label={`Usuń plik ${file.name}`} onClick={() => onRemove(index)}>
              <X size={14} />
            </button>
          )}
        </li>
      ))}
    </ul>
  )
}
