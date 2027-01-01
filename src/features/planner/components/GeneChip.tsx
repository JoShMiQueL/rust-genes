import { GeneSequence } from './GeneSequence'

interface GeneChipProps {
  readonly value: string
  readonly onRemove: () => void
}

export function GeneChip({ value, onRemove }: GeneChipProps) {
  return (
    <li className="planner-gene-chip">
      <GeneSequence value={value} className="planner-gene-sequence--chip" />
      <button
        type="button"
        className="planner-gene-chip__remove"
        onClick={onRemove}
        aria-label={`Eliminar ${value}`}
      >
        ×
      </button>
    </li>
  )
}
