import type { PlannerNotice as PlannerNoticeData } from '../model/types'

interface PlannerNoticeProps {
  readonly notice: PlannerNoticeData | null
}

export function PlannerNotice({ notice }: PlannerNoticeProps) {
  if (!notice) return null
  return (
    <div
      className={`planner-notice planner-notice--${notice.tone}`}
      role="status"
      aria-live="polite"
    >
      {notice.message}
    </div>
  )
}
