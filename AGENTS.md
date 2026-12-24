# Project instructions

## Project context
- Mealio uses a two-person Supabase household with RLS. Guest mode exposes only explicitly shared recipe fields and referenced photos, with no mutation or account permissions. Blank settings enable isolated IndexedDB development. Never publish account emails, activation codes or privileged keys.
- Match saved recipes with at least one selected ingredient, rank by coverage (complete first), and show missing ingredients. Preserve an optional ready-only filter. Preserve Turkish search, keyboard navigation and mobile layouts.

## Agent workflow
- For feature requests, coordinate through `team-lead` and delegate bounded work to the relevant specialists in `.github/agents/`.
- Use `product-planner` to clarify scope and acceptance criteria when needed. Assign implementation to the relevant frontend/backend specialist; avoid invoking roles that do not apply.
- After implementation, have `qa-engineer` create or update relevant tests and run the appropriate checks supported by the project. Report the exact commands and results; do not claim checks that were not run.
- Have `quality-reviewer` independently inspect the resulting diff and QA findings before finishing. The reviewer reports findings without editing code.
- Before consequential actions affecting the user's data, accounts, money, privacy, access, reputation, or external services, ask `security-guardian` for a read-only review. The guardian cannot authorize actions; obtain the user's explicit approval for the exact action and target. Never bypass approval prompts.
- Avoid having multiple agents edit the same files at once. The team lead owns integration and the final report.
- If the selected agent harness cannot invoke custom agents or subagents, perform the workflow sequentially where useful and say that delegation was unavailable.
- Read a matching skill in `.github/skills/` when its workflow applies; do not load unrelated skills.

## Change quality
- Preserve the project's existing user experience and technical constraints unless the request changes them.
- Consider accessibility, security, privacy, and failure cases relevant to the change.
- Prefer focused changes and explain material trade-offs in the handoff.
- Do not add third-party packages or send user data to a network service without a clear requirement.
