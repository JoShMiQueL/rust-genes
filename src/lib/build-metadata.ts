import type { BuildMetadata } from './app-info'

export const buildMetadata: BuildMetadata = {
  version: __APP_VERSION__,
  buildTime: __APP_BUILD_TIME__,
  environment: __APP_ENVIRONMENT__,
}
