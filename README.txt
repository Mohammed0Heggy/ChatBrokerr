ChatBrokerr assistant-engine cleanup

Apply
1. Extract the contents of this ZIP at the ChatBrokerr project root.
2. Run remove-stale-assistant-copies.ps1 from that extracted location in PowerShell.
3. The script checks the active engine and every present deletion target against the reviewed SHA-256 values before removing anything. It stops without deleting files if any present target differs.

Why the kept copy is live
The app entry imports Chatbot in src/App.js and renders it. Chatbot imports src/utils/product-finder.js. That adapter imports ./assistant-engine, which resolves to src/utils/assistant-engine.js. This active copy is retained unchanged (SHA-256 500bd6bce890303ef881f0a9a055a8155fae28f2fe705160714c49bad6b02039).

Files removed by the script
- src/lib/assistant-engine.js. No app source imports this path. It is a distinct, 3,986-line engine variant, not the current runtime copy.
- New folder/ChatBroker_engine_fix_v2/src/utils/assistant-engine.js. This is an unreferenced patch copy and differs from the active engine.
- New folder/ChatBroker_engine_fix_v2/README.txt. This belongs only to the old patch bundle and is not used by the app.
- New folder/ChatBroker_engine_fix_v2.zip. This old patch archive contains the same source and README as the extracted patch folder; both archive entries were byte-checked against those files.

No imports changed. No application source was edited. The inactive engine versions differ in parsing, session state, result handling, and response wording; the cleanup keeps the version the current app imports, as requested, rather than merging behavior from inactive variants.

Verification limits
The repo was inspected at commit af6490e33bbda1d94a1e401b14e07dd3dee217e7. Static source-reference searches found the runtime import chain above and no app references to the removed copies. A React build was not run because node_modules is absent. The cleanup script is limited to the four listed files and hash-checks them before deletion.
