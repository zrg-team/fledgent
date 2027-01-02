/**
 * What kind of project it is. It decides where work opens and which tools come first, and nothing else:
 * sessions, files and every setting are the same in all of them. What each one looks like is in
 * `apps/ui/src/app/modes.ts`.
 */
export const projectModes = ['generic', 'software', 'images', 'video', 'writing'] as const
export type ProjectModeId = (typeof projectModes)[number]

/** A project from before there were types has none, and a newer app can have saved one that is unknown here. */
export const modeOf = (saved?: string | null): ProjectModeId =>
  projectModes.find((id) => id === saved) ?? 'generic'
