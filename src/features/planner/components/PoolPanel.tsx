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
        <h2 id="planner-pool-title">Pool de genes</h2>
        <span className="planner-count">
          {pool.length} {pool.length === 1 ? 'gen' : 'genes'}
        </span>
      </div>
      <p className="planner-hint">
        Añade los genomas de tu inventario. Se mantienen en el orden en que los
        añades.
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
          Añadir gen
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
            Añadir
          </button>
        </div>
      </form>
      <p id="planner-pool-hint" className="planner-hint">
        6 letras: G, Y, H, W o X. Se normaliza a mayúsculas.
      </p>
      {error && (
        <p id="planner-pool-error" className="planner-field-error" role="alert">
          {error}
        </p>
      )}
      {pool.length > 0 ? (
        <ul className="planner-chip-list" aria-label="Genes del pool">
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
          Todavía no has añadido genes al pool.
        </p>
      )}
      <div className="planner-pool-footer">
        <button
          type="button"
          className="button button--subtle"
          onClick={onClear}
          disabled={pool.length === 0 && draft.length === 0}
        >
          Vaciar pool
        </button>
      </div>
    </section>
  )
}
