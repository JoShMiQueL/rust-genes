import type { KeyboardEvent } from 'react'
import type { PlanTimeline, StepDetail } from '../model/planner-timeline'
import type { PlanterDiagram as PlanterDiagramModel } from '../model/planter-diagram'
import { GeneSequence } from './GeneSequence'
import { PlanterDiagram } from './PlanterDiagram'

interface PlanTimelinePanelProps {
  readonly timeline: PlanTimeline
  readonly detail: StepDetail | null
  readonly diagram: PlanterDiagramModel | null
  readonly currentStepIndex: number
  readonly onSelectStep: (index: number) => void
  readonly onStepFirst: () => void
  readonly onStepBackward: () => void
  readonly onStepForward: () => void
  readonly onStepLast: () => void
}

export function PlanTimelinePanel({
  timeline,
  detail,
  diagram,
  currentStepIndex,
  onSelectStep,
  onStepFirst,
  onStepBackward,
  onStepForward,
  onStepLast,
}: PlanTimelinePanelProps) {
  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'ArrowRight') {
      event.preventDefault()
      onStepForward()
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault()
      onStepBackward()
    } else if (event.key === 'Home') {
      event.preventDefault()
      onStepFirst()
    } else if (event.key === 'End') {
      event.preventDefault()
      onStepLast()
    }
  }

  if (timeline.alreadyOwned) {
    return (
      <section
        className="planner-timeline"
        aria-labelledby="planner-timeline-title"
      >
        <h3 id="planner-timeline-title">Generation timeline</h3>
        <p className="planner-hint">
          No crossbreeding steps are needed:{' '}
          <GeneSequence
            value={timeline.finalResult}
            className="planner-gene-sequence--small"
          />{' '}
          is already available in the pool. There is no generation timeline to
          navigate.
        </p>
      </section>
    )
  }

  const activeIndex = detail ? detail.index : currentStepIndex

  return (
    <section
      className="planner-timeline"
      aria-labelledby="planner-timeline-title"
    >
      <h3 id="planner-timeline-title">Generation timeline</h3>
      <p className="planner-hint">
        Use the arrow keys (or Home/End) while the timeline has focus to move
        between generations, or select a step directly.
      </p>

      {/* Keyboard interaction lives on the timeline strip as a whole; each
          step is a real button for mouse, touch and screen-reader users. */}
      <div
        className="planner-timeline__strip"
        role="group"
        aria-label="Generation timeline navigation"
        tabIndex={0}
        onKeyDown={handleKeyDown}
      >
        <ol className="planner-timeline__steps">
          {timeline.entries.map((entry) => {
            const selected = entry.index === activeIndex
            return (
              <li key={entry.index}>
                <button
                  type="button"
                  className={
                    selected
                      ? 'planner-timeline__step planner-timeline__step--selected'
                      : 'planner-timeline__step'
                  }
                  aria-pressed={selected}
                  aria-label={`Generation ${entry.generation}: result ${entry.result}, matched ${entry.matched} of 6${entry.centreIsJunk ? ', junk centre' : ''}`}
                  onClick={() => onSelectStep(entry.index)}
                >
                  <span className="planner-timeline__generation">
                    G{entry.generation}
                  </span>
                  <GeneSequence
                    value={entry.result}
                    className="planner-gene-sequence--small"
                  />
                  <span className="planner-timeline__score">
                    {entry.matched}/6
                  </span>
                </button>
              </li>
            )
          })}
        </ol>
      </div>

      {detail && (
        <div className="planner-step-detail" aria-live="polite">
          <h4>
            Generation {detail.generation} of {detail.stepCount}
          </h4>
          <dl className="planner-step-detail__facts">
            <div>
              <dt>{detail.centreLabel}</dt>
              <dd>
                {detail.centreIsJunk || detail.centre === null ? (
                  <span className="planner-step-detail__junk">
                    Junk seed (random centre, no parent genome)
                  </span>
                ) : (
                  <GeneSequence value={detail.centre} />
                )}
              </dd>
            </div>
            <div>
              <dt>
                {detail.donorCount === 1
                  ? 'Donor (planting order)'
                  : `Donors in planting order (${detail.donorCount})`}
              </dt>
              <dd>
                {detail.donorCount === 0 ? (
                  <span className="planner-step-detail__junk">
                    No donors in this step
                  </span>
                ) : (
                  <ol className="planner-step-detail__donors">
                    {detail.donors.map((donor, index) => (
                      <li key={`${index}-${donor}`}>
                        <span className="planner-step-detail__donor-order">
                          {index + 1}.
                        </span>{' '}
                        <GeneSequence
                          value={donor}
                          className="planner-gene-sequence--small"
                        />
                      </li>
                    ))}
                  </ol>
                )}
              </dd>
            </div>
            <div>
              <dt>Resulting genome</dt>
              <dd>
                <GeneSequence value={detail.result} />
              </dd>
            </div>
            <div>
              <dt>Matched score ({detail.modeLabel})</dt>
              <dd>{detail.matchedLabel}</dd>
            </div>
          </dl>
          {diagram && (
            <div className="planner-step-detail__diagram">
              <h5 className="planner-step-detail__diagram-title">
                Planting layout for this step
              </h5>
              <PlanterDiagram diagram={diagram} showGenomes />
              <p className="planner-hint">
                Each cell shows where to plant: the centre first, then the
                donors following the numbers. Slots marked unused stay empty in
                this step.
              </p>
            </div>
          )}
          <p className="planner-hint">
            Donor order matters: crossing is positional, so plant the centre
            first and then the donors in the order shown.
          </p>
        </div>
      )}
    </section>
  )
}
