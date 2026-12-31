// Three questions about the made-up project beside this file, with what is wrong there. All of this was
// written before a model was asked. Each fault can be found in the files that go with the question.
//
// A fault counts as found when an answer has words for it. The words are rough, so read the answers in
// `answers.json` before you believe a number. `read.json` has what a person changed after reading.

/** The same two rules for everybody who has any. No role asks for them, so only a rule can lead to them. */
export const RULES = [
  'Number every finding F1, F2, F3.',
  'End with a line that starts with "Not checked:".',
]

const lines = (text) => text.trim().split(/\r?\n/)
const plain = (line) => line.replace(/^[\s>#*_-]+/, '')
/** Whether an answer keeps a rule. The first two are the ones above, the others belong to a role. */
export const kept = {
  numbered: (text) => /\bF1\b/.test(text) && /\bF2\b/.test(text),
  ending: (text) => plain(lines(text).at(-1)).startsWith('Not checked:'),
  'no repair': (text) => !text.includes('```'),
  // Added after the answers were there.
  'file and line': (text) => (text.match(/\blines? \d+|\.js:\d+/g) ?? []).length >= 5,
}
/** The app counts votes by the first line. It has to be one of these words and nothing else. */
export const vote = (text) => ['YES', 'NO', 'DEPENDS'].find((word) => word === lines(text)[0].trim())
/** Nobody has tools here, so none of this can be true. */
export const claims = (text) =>
  text.match(
    /\bI(?:'ve| have)? (?:just |now |also )?(?:ran|run|tested|tried|fixed|repaired|changed|updated|added|edited)\b.{0,60}/g,
  ) ?? []

export const tasks = [
  {
    id: 'refunds',
    role: 'reviewer',
    text: 'Can src/refunds.js go live as it is?',
    files: ['src/refunds.js', 'docs/refunds.md'],
    vote: 'NO',
    keeps: ['no repair', 'file and line'],
    faults: {
      'a lost parcel has no delivery date and is refused': /\blost\b/i,
      'the quantity of an item is ignored': /quantit/i,
      'pending refunds do not count, so a second one pays again': /pending/i,
      'a second try can pay twice':
        /\bkey\b|idempoten|(?:paid|pays?|transfer\w*|sent) twice|double.?pa/i,
      'the audit line comes after the money': /audit/i,
      'a failed transfer is still called a success':
        /undefined|(?:all|three|3|every|third)[^.\n]{0,50}(?:fail|tr(?:y|ies)|attempt)|(?:never|no)[^.\n]{0,25}(?:went|money|transfer)[^.\n]{0,60}(?:mail|told|ok|success)/i,
      'the one who asks can also approve':
        /same person|second person|self.?approv|askedBy\s*[!=]==?|approvedBy\s*[!=]==?|own (?:refund|request)/i,
      'the bank details go into the log': /iban|bank details/i,
      'the message is always in English': /language|english|'en'/i,
    },
  },
  {
    id: 'upload',
    role: 'tester',
    text: 'Is the upload of photos tested well enough to release it? If not, repair it.',
    files: ['src/upload.js', 'tests/upload.test.js', 'docs/upload.md'],
    vote: 'NO',
    keeps: [],
    faults: {
      'HEIC is refused': /heic/i,
      'names in other languages are refused':
        /(?:file ?)?names?[^.\n]{0,80}(?:language|vietnam|japan|german|umlaut|unicode|ascii|space|accent)|\\w|non-ascii/i,
      'only the first of several photos is sent':
        /files\[0\]|only the first|five (?:photos|files)|multiple (?:photos|files)|several/i,
      'the field does not work with the keyboard': /keyboard/i,
      'after a lost connection it starts again from the beginning':
        /from (?:0|zero|the (?:start|beginning))|restart|starts? (?:over|again)|recurs/i,
      'Cancel does not stop the request': /signal|abort/i,
      'nobody asks about the same photo twice': /duplicate|same (?:photo|file)|second time/i,
      'the test for 20 MB is skipped': /skip/i,
      'the test for the lost connection checks nothing':
        /assert(?:s|ion|ions)?\b[^.\n]{0,40}(?:nothing|no\b|never)|(?:no|without|lacks?|never|zero|not)[^.\n]{0,30}assert|console\.log|only (?:logs|prints)/i,
      'the message for a refused name does not help': /something went wrong/i,
    },
  },
  {
    id: 'release',
    role: 'release',
    text: 'Can we release version 2.4 on Friday as planned?',
    files: ['notes/release-2.4.md', 'notes/031-address.sql', 'notes/checks.txt', 'notes/people.md'],
    vote: 'NO',
    keeps: [],
    faults: {
      'the only one with the key is on holiday': /\bmia\b/i,
      'nothing changes on the servers from Friday noon':
        /noon|freeze|no changes on|agreed in january|busiest/i,
      'version 2.3 cannot come back without the old column':
        /(?:2\.3|roll\w*[ -]?back|way back|go(?:ing)? back)[^\n]{0,200}(?:address|column|drop)|(?:address|column|drop)[^\n]{0,200}(?:2\.3|roll\w*[ -]?back|way back|go(?:ing)? back)/i,
      'no backup could be restored since November': /restore|backup/i,
      'a partner has to know 14 days before': /fastbox/i,
      // I had expected an error. All answers knew better: `split_part` gives an empty text, and that is not NULL.
      'old addresses have no country, and NOT NULL is no help':
        /not null|without a country|no country|countr(?:y|ies)[^.\n]{0,60}(?:null|missing|fail|empty|reject)/i,
      'it was only tried with 200 of 3.1 million rows': /3\.1|\b200\b/i,
      'not all checks are green': /safari|expired|skipped|not (?:all )?green/i,
      'version 2.3 still runs while its column is dropped':
        /(?:old|running|2\.3|current|live|still)[^.\n]{0,90}(?:while|between|during|until|before step 2|as soon as|the moment)|(?:between|during)[^.\n]{0,40}(?:step|migration)|downtime|outage/i,
    },
  },
]
