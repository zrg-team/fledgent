# Where a part of this program comes from

The code in `src/tidy` finds what can be better in memories. It is our own, and two things in it go back to [agentdream](https://github.com/mvplab-ai/agentdream/tree/358d380f71e6449c2d02309e1e3ee449f96d1bc0) 0.2.0 by mvplab-ai:

- **How a model is asked,** in `find.md` and `ask.rs`: all notes in one question, three kinds of changes, and a list of changes as the answer.
- **The forms of the usual keys,** in `engines/secret`, which the app uses too. They come from its `redact.py`.

The archive of that commit has the SHA-256 `d752cc7cf613948ecee5572a79342cdb56af120a1643bb2fdab2076239808c9c`. The library itself is not included and never runs. When it has a new version, look at what is new there, and take over by hand what helps.

The idea to look for lost sentences by rule comes from [remfold](https://github.com/vasicm4/remfold/tree/127ab2c1184633dbc56b9299a29abf9dd58dc6ef). None of its code is included.

Why agentdream was chosen, and what is different here, is in [How memories are optimized](../../docs/MEMORY-OPTIMIZATION.md).

## License of agentdream

MIT License

Copyright (c) 2026 systemagents-ai

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
