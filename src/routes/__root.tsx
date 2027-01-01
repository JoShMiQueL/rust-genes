import type { ReactNode } from 'react'
import {
  HeadContent,
  Link,
  Outlet,
  Scripts,
  createRootRoute,
} from '@tanstack/react-router'
import { navItems } from '../lib/navigation'
import '../styles/app.css'

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'Rust Genes' },
      {
        name: 'description',
        content: 'Gene crossbreeding planner and scanner for Rust Genes.',
      },
    ],
  }),
  component: RootComponent,
})

function RootComponent() {
  return (
    <RootDocument>
      <Outlet />
    </RootDocument>
  )
}

function RootDocument({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        <div className="app-shell">
          <header className="site-header">
            <div className="site-header__inner">
              <Link
                to="/"
                className="brand"
                aria-label="Rust Genes, go to home"
              >
                <span className="brand__mark" aria-hidden="true">
                  RG
                </span>
                <span className="brand__text">Rust Genes</span>
              </Link>
              <nav className="site-nav" aria-label="Main navigation">
                {navItems.map((item) => (
                  <Link
                    key={item.to}
                    to={item.to}
                    activeProps={{ className: 'nav-link is-active' }}
                    inactiveProps={{ className: 'nav-link' }}
                    activeOptions={{ exact: item.to === '/' }}
                  >
                    {item.label}
                  </Link>
                ))}
              </nav>
            </div>
          </header>
          <main className="site-main">{children}</main>
          <footer className="site-footer">
            <p>Rust Genes · 2027 rewrite · M1 scaffold</p>
          </footer>
        </div>
        <Scripts />
      </body>
    </html>
  )
}
