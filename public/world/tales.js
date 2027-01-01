/**
 * What is said on the planets. Each entry is who speaks, a number in the crew of the planet or `you`, and the words. The
 * first talks belong to the three problems in the chapter, in the same order. Afterwards Fledgent says `help`, and then
 * they say what is `good` now.
 */
Fl.tales = {
  sync: {
    spots: ['rules', 'news', 'gap'],
    talks: [
      [[0, 'Tabs. CLAUDE.md says so.'], [3, 'Spaces. AGENTS.md says so.'], [6, 'I have no file. I guess.']],
      [[2, 'We have a new rule!'], [5, 'Since when?']],
      [[1, 'My half is ready!'], [4, 'Mine, too. Just a bit lower.']],
      [[7, 'Who uses tabs here?'], [0, 'Everybody who is right.']],
    ],
    help: 'One click. Same rules for everybody.',
    good: [[0, 'Same rules, same bridge.'], [5, 'I heard about the new rule, too.'], [4, 'It fits!'], [6, 'Now I have rules, too.']],
  },
  memory: {
    spots: ['told', 'start', 'truth'],
    talks: [
      [['you', 'I told you last week!'], [2, 'You told Claude Code.'], [0, 'I thought you only talk with me.']],
      [[4, 'Hi! What is this project about?'], [0, 'The same question. Every morning.']],
      [[1, 'The port is 3000.'], [6, 'No, 8080. I wrote it down.']],
      [[3, 'My notes just flew away.'], [5, 'I never had any.']],
    ],
    help: 'Told once is enough. I pass it on.',
    good: [[2, 'Claude Code wrote it down for me.'], [4, 'I just started. I know it all.'], [6, '3000. It is in the notes.'], [0, 'Told once. That was enough.']],
  },
  tasks: {
    spots: ['chat', 'who', 'done'],
    talks: [
      [['you', 'Where are the tasks?'], [3, 'In a chat. From Tuesday.'], [0, 'Or was it March?']],
      [[4, 'Who built this, and why?'], [2, 'It was there when I came.']],
      [[5, 'Done!'], [1, 'Done with what?']],
      [[6, 'Did we not talk about this?'], [2, 'I was in another chat.']],
    ],
    help: 'I keep them where everybody looks.',
    good: [[1, 'Next card, please.'], [4, 'Session 12 built it. Here it is.'], [5, 'Done. Look, it says so.'], [3, 'No more scrolling!']],
  },
  credits: {
    spots: ['stop', 'next', 'limit'],
    talks: [
      [[0, 'Out of credits. See you at 5 pm.'], [6, 'But it has the plan in its head!']],
      [['you', 'Codex, please go on.'], [3, 'Sure! With what?']],
      [[5, 'It was at 97 percent.'], ['you', 'And you tell me now?']],
      [[4, 'I have plenty of time.'], [1, 'Zzz…']],
    ],
    help: 'Codex has the summary. Go on!',
    good: [[3, 'Step 4 is mine now.'], [4, 'I read the summary. Go!'], [6, 'Sleep well. We go on.'], [5, 'And we have lift-off!']],
  },
  running: {
    spots: ['many', 'same', 'wait'],
    talks: [
      [['you', 'How many are working in here?'], [3, 'Three?'], [4, 'Seven.'], [6, 'I only see clouds.']],
      [[0, 'I changed checkout.ts.'], [1, 'Me, too.']],
      [[2, 'May I? I asked at noon.'], [7, 'Nobody saw it.']],
      [[5, 'Is anybody else here?'], [3, 'Who said that?']],
    ],
    help: 'I call you when one of them needs you.',
    good: [[3, 'Seven at work. One waits for you.'], [0, 'You take the cart.'], [1, 'And you the checkout.'], [2, 'Thanks for the yes!']],
  },
  grow: {
    spots: ['voice', 'rule', 'wall'],
    talks: [
      [['you', 'Test first. I said so yesterday!'], [4, 'Good point! I will remember it.'], [2, 'Until tonight.']],
      [[6, 'Whose rule is that?'], [5, 'It was here when I came.']],
      [[0, 'The wall fell again.'], [1, 'Yesterday I was not born yet.']],
      [[3, 'I planted this yesterday, too.'], [2, 'We all did.']],
    ],
    help: 'That is a rule now, for all of them.',
    good: [[4, 'Test first. Got it, and for good.'], [5, 'This one is from Monday. It says so.'], [0, 'And the wall stands!'], [2, 'I just water it.']],
  },
  skills: {
    spots: ['one', 'gate', 'pack'],
    talks: [
      [[2, 'Is there a database?'], [1, 'For me, yes.'], [0, 'And the release skill is mine.']],
      [[3, 'I just ran it from the internet.'], [4, 'What does it do?'], [3, 'No idea.']],
      [[5, 'I carry 60 tools to work. Every day.'], [6, 'How many do you need?'], [5, 'One.']],
      [[0, 'I can ship a release!'], [2, 'I do it by hand.'], [1, 'I release balloons.']],
    ],
    help: 'Added once. Now all of you have it.',
    good: [[2, 'The skill and the database. Both right here!'], [3, 'First checked, then installed.'], [5, 'One tool, when I need it. Ah!'], [7, 'One cable less to trip over.']],
  },
  nest: {
    spots: ['egg', 'test', 'hats'],
    talks: [
      [[0, 'It has read everything. Twice.'], [6, 'And what did it learn?'], [0, 'To read.']],
      [[1, 'I learned something new!'], [2, 'And does it help?']],
      [[3, 'I am the writer, the builder and the tester.'], [4, 'And which of them is good at it?']],
      [[5, 'One more page. Maybe this one helps.'], [6, 'You said that yesterday.']],
    ],
    help: 'I test it. Only what helps stays.',
    good: [[0, 'It flies! Did you see that?'], [2, 'Nine with it, four without. It stays.'], [3, 'I only write now. What a relief.'], [7, 'Every feather is something it learned.']],
  },
}
