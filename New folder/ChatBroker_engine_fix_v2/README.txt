Chat Broker - assistant engine fix v2

Replace:
src/utils/assistant-engine.js

This version retains the previous three fixes and adds the root-cause fix for
empty model picks and incomplete "show more" pagination:

- When the deterministic rules engine has completed a product search
  (session.matched is an array, including an empty array), its result set and
  pagination are authoritative. The LLM cannot overwrite those cards with a
  text-only answer or an empty picks array.
- "نتائج أكتر" pages through the complete ranked match list, three cards at a
  time. It does not rely on the LLM's limited picks list.
- The exhausted-results message is reached only after all ranked matches have
  been marked as displayed.

Retained fixes:
- criteriaKey uses criteria.size.
- The question counter is incremented once in askReply only.
- Duplicate-reply handling no longer changes the user's search criteria.

Validation performed:
- node --check passed.
- Smoke test with an 8-product mock car catalog and an askModel stub returning
  the exact empty-picks text-only answer reproduced the old issue before the
  patch. After the patch, the engine returned cards 1-3, then 4-6, then 7-8;
  only the next request returned the no-more-results response.

This ZIP contains only the engine file and this README. It is not a full
project build and was not tested against the live Supabase catalog.
