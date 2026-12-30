import path from 'node:path'
/** The Python of the app, or another one that is to be tried. */
export const python =
  process.env.FLEDGENT_PYTHON ||
  path.resolve('dist/python', process.platform === 'win32' ? 'python.exe' : 'bin/python3')
