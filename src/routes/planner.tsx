import { createFileRoute } from '@tanstack/react-router'
import { PlannerPage } from '../features/planner/components/PlannerPage'

export const Route = createFileRoute('/planner')({
  head: () => ({
    meta: [{ title: 'Planner · Rust Genes' }],
  }),
  component: PlannerPage,
})
