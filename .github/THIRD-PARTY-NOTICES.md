# Third-party material

Skills are copied unchanged by [`scripts/vendor-skills.sh`](../scripts/vendor-skills.sh), which records the source commit of each. `project-rules` is written for this project.

| Skill | Source | Licence |
|---|---|---|
| `test-driven-development`, `systematic-debugging`, `verification-before-completion`, `receiving-code-review` | [obra/superpowers](https://github.com/obra/superpowers) | MIT, [copy](licenses/superpowers.txt) |
| `security-review`, `test-gap-audit`, `github-actions-hardening` | [github/awesome-copilot](https://github.com/github/awesome-copilot) | MIT, [copy](licenses/awesome-copilot.txt) |
| `frontend-design` | [anthropics/skills](https://github.com/anthropics/skills) | Apache-2.0, [copy](skills/frontend-design/LICENSE.txt) |
| `vercel-react-best-practices` (upstream folder `react-best-practices`) | [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills) | MIT, as declared in its `SKILL.md` and the upstream README; no licence file upstream |
| `tauri-v2` | [nodnarbnitram/claude-code-extensions](https://github.com/nodnarbnitram/claude-code-extensions) | MIT, [copy](licenses/claude-code-extensions.txt) |
| `playwright-cli` | [microsoft/playwright-cli](https://github.com/microsoft/playwright-cli) | Apache-2.0, [copy](licenses/playwright-cli.txt) |
| `rust-skills` (`SKILL.md`, `rules/`, `references/`) | [leonardomso/rust-skills](https://github.com/leonardomso/rust-skills) | MIT, [copy](licenses/rust-skills.txt) |

The development agents in `agents/` are rewritten for this project. They draw on ideas from these MIT-licensed agents: `rug-orchestrator`, `gem-implementer`, `gem-reviewer`, `qa-subagent`, `playwright-tester` and `expert-react-frontend-engineer` from github/awesome-copilot, and `tauri-v2-expert` from nodnarbnitram/claude-code-extensions.
