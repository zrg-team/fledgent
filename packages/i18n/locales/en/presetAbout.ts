export const presetAbout = {
  semble:
    'Finds the code that answers a question and returns only those lines. Downloads a small search model at the first use.',
  codegraph:
    'Answers how code works, with the source and the calls between functions, from an index of the project.',
  'code-review-graph':
    'Maps functions, callers and tests, so a review reads only what a change affects.',
  'codebase-memory': 'Keeps a graph of functions, calls and routes that stays between sessions.',
  context7: 'Current documentation and code examples for the libraries you use, by version.',
  deepwiki: 'Answers questions about any public GitHub repo and shows its wiki.',
  gitmcp: 'Reads the documentation and code of any public GitHub repo.',
  'basic-memory': 'Notes the agent writes and finds again later, kept as Markdown files you can read.',
  obsidian: 'Reads, searches and edits the notes in an Obsidian vault or a folder of Markdown.',
  markitdown: 'Turns PDF, Office files and web pages into short Markdown.',
  exa: 'Searches the web and returns the relevant text of each page.',
  'grep-app': 'Searches real code in public GitHub repos for examples of how something is used.',
  'microsoft-learn': 'Official Microsoft and Azure documentation with code samples.',
  'aws-knowledge': 'Official AWS documentation, guides and regional availability.',
  'cloudflare-docs': 'Searches the Cloudflare documentation.',
  'openai-docs': 'OpenAI developer documentation and API reference.',
  'claude-code-docs': 'The Claude Code documentation: settings, hooks, skills and more.',
  'hugging-face': 'Looks up models, datasets and other repos on Hugging Face.',
  'langchain-docs': 'Documentation of LangChain, LangGraph and LangSmith.',
  svelte: 'Svelte and SvelteKit documentation, and a check for common mistakes in components.',
  'astro-docs': 'Searches the Astro documentation.',
} as const
