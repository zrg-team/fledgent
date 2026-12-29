/** What the agents of the sample remember. `name_` is the title of a note, and `name` its text. */
export const memoryText = {
  tests_: 'Run the tests before you finish',
  tests:
    'Run `pnpm lint` and `pnpm test` before you say that a change is done. A red test is reported as red, with its output.\n\n**Why:** two versions went out with a broken project list.\n\n**How:** also for small changes. The rest is in [[release]].',
  checks_: 'Lint and tests before a pull request',
  checks: 'Lint and tests have to pass before a pull request.',
  pages_: 'How the project list is read',
  pages: 'The project list is read with page numbers, 20 at a time.',
  small_: 'One pull request, one change',
  small:
    'A pull request changes one thing and says what was tested, see [[tests]]. Larger work is split into steps that can go out on their own, behind a flag if needed: [[flags]].',
  words_: 'Plain words in the interface',
  words:
    'Buttons say what happens: “Archive project”, not “Submit”. No exclamation marks. Errors say what the user can do next.\n\nThe texts of the last design are in [[designs]].',
  packages_: 'Ask before adding a package',
  packages:
    'Every new package is discussed first. Small helpers are written here.\n\n**Why:** a date package once doubled the size of the page, see [[slow]].',
  cursor_: 'The project list reads by cursor',
  cursor:
    'The list asks for 50 projects at a time with a cursor. Page numbers skipped rows while others were added.\n\n- The cache is in `src/projects/cache.ts` and holds three pages\n- A filter starts a new cursor, see [[search]]\n- Old fields of the answer stay, see [[contract]]',
  status_: 'Projects have a status since December',
  status:
    'A project is `active`, `paused` or `archived`. Those that existed started as active. The change is in `db/migrations/0042_status.sql`, made by the rules in [[migrations]].',
  migrations_: 'Migrations only go forward',
  migrations:
    'A migration is never changed after it has run anywhere. A mistake is fixed by the next one.\n\n**Why:** the test server and the real one had different columns for a week.',
  contract_: 'Why the API keeps its old fields',
  contract:
    'The phone app reads `owner_name` until version 4 is gone. New fields are added beside it. The check is in `tests/contract.test.ts`, and [[tests]] runs it.',
  flags_: 'New parts hide behind a flag',
  flags:
    'Flags are in `src/flags.ts`. A flag goes away two weeks after everybody has the new part. The board has a list of them: [[board]].',
  scroll_: 'Going back keeps the place in the list',
  scroll:
    'The list remembers its cursor and how far it was scrolled, in the address. Users asked for this more than for anything else. It depends on [[cursor]].',
  cookie_: 'Sign-in lives in a cookie',
  cookie:
    'The session is in a cookie that scripts cannot read, never in local storage. It ends after 14 days. The phone app uses a token instead, see [[contract]].',
  search_: 'Search ignores accents',
  search:
    'Names are compared without accents, so “ha noi” finds “Hà Nội”. The database does it with its own index, see [[migrations]].',
  release_: 'How a version goes out',
  release:
    '1. All tests, see [[tests]]\n2. Notes in both languages\n3. A tag, which starts the deployment\n4. Ten minutes of watching the logs, see [[logs]]',
  phone_: 'The navigation bar on phones',
  phone:
    'It has five places at most. A sixth goes into “More”. Both widths are checked by [[tests]], and the picture is in [[designs]].',
  slow_: 'What made the list slow',
  slow: 'Every row asked for its owner. One request for all owners of a page took it from 1.9 s to 140 ms. The cursor came later: [[cursor]].',
  sample_: 'Sample data comes from one file',
  sample:
    '`tests/fixtures/projects.json` is used by all tests and by the preview. Real data never goes into it.',
  designs_: 'Where the designs are',
  designs: 'All screens are in the file “Atlas 3”: https://example.com/designs/atlas-3',
  board_: 'Open work is on the team board',
  board: 'https://example.com/boards/atlas has what is planned, what waits and the list of flags.',
  logs_: 'Where the server writes its logs',
  logs: 'https://example.com/logs, project “atlas-web”. Errors of the last deployment are in the first view.',
  role_: 'Knows the web side best',
  role: 'Builds the interface and knows React well. Changes in the database are worth one more sentence of explanation.',
  cents_: 'Amounts are whole cents',
  cents:
    'All amounts are integers in the smallest unit of the currency. Never use floating point numbers, also not in tests.',
  twice_: 'Webhooks can arrive twice',
  twice:
    'The provider sends a message again when the answer takes longer than 5 seconds. `events.seen` keeps every ID for 30 days. See [[cents]] for the amounts in it.',
  refunds_: 'Work on refunds',
  refunds:
    'Refunds go through `POST /refunds` and need the ID of the payment. A second request for the same payment answers with the first refund.\n\n- Tests run with `pnpm test refunds`\n- The provider rounds down',
  reviewed_: 'Review of every data request',
  reviewed:
    'Looked at 31 requests. Four had no limit and were fixed. The report of payments still reads whole tables and is planned for later.',
  sandbox_: 'Only test against the sandbox',
  sandbox:
    'Never call the real provider from a test or from a script. The keys of the sandbox start with `test_`.',
  provider_: 'Documents of the payment provider',
  provider:
    'https://example.com/payments/docs. The page about webhooks is the one that is needed most: [[twice]].',
  apart_: 'Keep test data apart',
  apart: 'Test data has its own folder and its own database. It never touches the notes of a user.',
  offline_: 'Notes work without a network',
  offline:
    'Every change goes into a local list first and is sent later. The newer change wins, for each paragraph.',
  voice_: 'How the site speaks',
  voice: 'Short sentences, no superlatives. Every page has one thing that a visitor can do.',
  pictures_: 'Where the pictures come from',
  pictures: 'Only from the folder `brand/2026`. Older ones show the old logo.',
  launch_: 'The page for the launch',
  launch: 'It goes live on January 12. Prices are added on the evening before.',
  freeze_: 'Days without a release',
  freeze: 'Nothing goes live from January 10 to 15, because of the audit.',
  language_: 'Answer in English',
  language: 'Answer in English and keep it short. Code and names of files stay as they are.',
  why_: 'Commit messages say why',
  why: 'The first line says what changes, the text below says why. No list of files.',
  handbook_: 'The team handbook',
  handbook: 'https://example.com/handbook has the rules for reviews, on-call weeks and holidays.',
} as const
