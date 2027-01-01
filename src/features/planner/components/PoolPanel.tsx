import { GeneChip } from './GeneChip'

interface PoolPanelProps {
  readonly pool: readonly string[]
  readonly draft: string
  readonly error: string | null
  readonly onDraftChange: (value: string) => void
  readonly onAdd: () => void
  readonly onRemove: (index: number) => void
  readonly onClear: () => void
}

export function PoolPanel({
  pool,
  draft,
  error,
  onDraftChange,
  onAdd,
  onRemove,
  onClear,
}: PoolPanelProps) {
  return (
    <section className="planner-panel" aria-labelledby="planner-pool-title">
      <div className="planner-panel__head">
        <h2 id="planner-pool-title">Gene pool</h2>
        <span className="planner-count">
          {pool.length} {pool.length === 1 ? 'gene' : 'genes'}
        </span>
      </div>
      <p className="planner-hint">
        Add the genomes from your inventory. They are kept in the order you add
        them.
      </p>
      <form
        className="planner-pool-form"
        onSubmit={(event) => {
          event.preventDefault()
          onAdd()
        }}
        noValidate
      >
        <label className="planner-label" htmlFor="planner-pool-input">
          Add gene
        </label>
        <div className="planner-pool-row">
          <input
            id="planner-pool-input"
            className="planner-input planner-input--gene"
            type="text"
            maxLength={6}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            placeholder="GYYXWX"
            value={draft}
            onChange={(event) => onDraftChange(event.target.value)}
            aria-invalid={error ? 'true' : 'false'}
            aria-describedby={
              error ? 'planner-pool-error' : 'planner-pool-hint'
            }
          />
          <button type="submit" className="button planner-add-button">
            Add
          </button>
        </div>
      </form>
      <p id="planner-pool-hint" className="planner-hint">
        6 letters: G, Y, H, W, or X. Input is normalized to uppercase.
      </p>
      {error && (
        <p id="planner-pool-error" className="planner-field-error" role="alert">
          {error}
        </p>
      )}
      {pool.length > 0 ? (
        <ul className="planner-chip-list" aria-label="Pool genes">
          {pool.map((gene, index) => (
            <GeneChip
              key={gene}
              value={gene}
              onRemove={() => onRemove(index)}
            />
          ))}
        </ul>
      ) : (
        <p className="planner-empty-inline">
          You have not added any genes to the pool yet.
        </p>
      )}
      <div className="planner-pool-footer">
        <button
          type="button"
          className="button button--subtle"
          onClick={onClear}
          disabled={pool.length === 0 && draft.length === 0}
        >
          Clear pool
        </button>
      </div>
    </section>
  )
}
