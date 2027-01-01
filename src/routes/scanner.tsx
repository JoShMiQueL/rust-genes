import { createFileRoute } from '@tanstack/react-router'
import { ScannerPage } from '../features/scanner/components/ScannerPage'

export const Route = createFileRoute('/scanner')({
  head: () => ({
    meta: [{ title: 'Scanner · Rust Genes' }],
  }),
  component: ScannerPage,
})
