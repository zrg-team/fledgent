export const tray = {
  title: 'Icon beside the clock',
  hint: 'Stays when you close the window, and needs almost no memory. Your sessions go on, the icon shows when one needs you, and a click opens the window again.',
  notify: 'Desktop notifications',
  notifyHint:
    'When a session needs your answer, or something has finished while you look at something else.',
  login: 'Start with the computer',
  loginHint: 'Start Fledgent automatically when you sign in.',
  iconOnly: 'Show only the icon at sign-in',
  iconOnlyHint: 'Keep the window closed at sign-in. Opening Fledgent yourself always shows the window.',
  open: 'Open Fledgent',
  quit: 'Quit',
  working: { one: '{count} session is working', other: '{count} sessions are working' },
  waiting: 'Needs your answer',
  done: 'Has finished',
  failed: 'Closed with an error',
} as const
