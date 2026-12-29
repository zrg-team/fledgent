import type { Cues } from '../../cues'

export const cues: Cues = {
  self: "I am|I'm|I’m|I've|I’ve|I have|I work|I live|I speak|I like|I love|I hate|I prefer|I know|I don't know|I use|call me|my (?:name|role|job|team|company|background|level|time ?zone)",
  order:
    "always|never|please|do|don't|don’t|avoid|use|run|answer|reply|respond|write|keep|ask|check|test|commit|push|show|explain|tell|read|add|remove|follow|format|create|put|name|start|stop|end|finish|wait|call|prefer|make|let|leave|only|no|be|review|update|build|deploy|when|before|after|if",
  rule: "always|never|must|must not|mustn't|should|shouldn't|make sure|do not|don't|don’t|instead of",
  found: String.raw`(?:is|are|lives?|stays?|found|located|kept|stored|tracked|listed|described|documented|look)\s+(?:in|at|on|under|here)(?!\p{L})`,
  where:
    'folder|directory|channel|board|wiki|drive|dashboard|spreadsheet|document|repo|notion|figma|jira|slack|linear|confluence|trello|sentry|grafana',
  see: 'see',
}
