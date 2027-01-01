interface GeneSequenceProps {
  readonly value: string
  readonly className?: string
}

function letterClass(char: string): string {
  if (char === 'G' || char === 'Y' || char === 'H') {
    return 'planner-gene-letter planner-gene-letter--green'
  }
  if (char === 'W' || char === 'X') {
    return 'planner-gene-letter planner-gene-letter--red'
  }
  return 'planner-gene-letter planner-gene-letter--neutral'
}

export function GeneSequence({ value, className }: GeneSequenceProps) {
  return (
    <span
      className={
        className
          ? `planner-gene-sequence ${className}`
          : 'planner-gene-sequence'
      }
    >
      {Array.from(value).map((char, index) => (
        <span key={`${index}-${char}`} className={letterClass(char)}>
          {char}
        </span>
      ))}
    </span>
  )
}
