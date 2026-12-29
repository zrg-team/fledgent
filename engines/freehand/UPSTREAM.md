# Microsoft Freehand runtime

The bundled Python files in `freehand/` are unmodified from the [freehand-ai 0.2.0](https://pypi.org/project/freehand-ai/0.2.0/) universal wheel under the included MIT license.
Wheel SHA-256 `29d870498550680d6c9ef276f35c5d181ac3cf9c3634ca4e267b1347e25204aa`.

The local stdio adapter uses the upstream Bash schema and `Agent.tool_bash` directly. It never calls a model provider or starts the Freehand CLI. The selected client manages model calls, login, transcripts, context and approvals. The command runs as the current OS user. No network listener is created. Output files live in a private temporary session directory and are removed on clean shutdown. The live working directory is the registered project. This interface does not provide filesystem isolation.

The unmodified mcp.py and mcp_oauth.py in this distribution are from the same wheel. Fledgent supplies the session-scoped freehand shell function and the TypeScript configuration reader. The router uses upstream mcp.Client and result_text for one invocation per connection. Client-private OAuth sessions and persistent transports are not imported.
