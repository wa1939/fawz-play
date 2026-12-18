import type * as React from 'npm:react@18.3.1'

import { template as drawPublished } from './draw-published.tsx'
import { template as completeFootballSquad } from './complete-football-squad.tsx'
import { template as completeTeamRoster } from './complete-team-roster.tsx'

export interface TemplateEntry {
  component: React.ComponentType<any>
  subject: string | ((data: Record<string, any>) => string)
  displayName?: string
  previewData?: Record<string, any>
  to?: string
}

export const TEMPLATES: Record<string, TemplateEntry> = {
  'draw-published': drawPublished,
  'complete-football-squad': completeFootballSquad,
  'complete-team-roster': completeTeamRoster,
}
