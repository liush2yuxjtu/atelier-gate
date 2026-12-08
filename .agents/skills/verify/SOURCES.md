# Sources

- [Anthropic's Claude Code `/verify` documentation](https://code.claude.com/docs/en/skills#run-and-verify-your-app) and the community-extracted Claude Code bundled `/verify` workflow (`asgeirtj/system_prompts_leaks` — `Anthropic/claude-code/skills/verify/SKILL.md`): runtime-first verification, multi-level nested skill discovery along touched directories, cold-start persistence, conservative self-maintenance ("edit only when it steered you wrong"), `Push on it` (`🔍`) adversarial probing, and strict verdicts.
- [Superpowers: verification-before-completion](https://github.com/obra/superpowers/blob/22f0b463e7a5e579904dd6211a5f9f/skills/verification-before-completion/SKILL.md): MIT-licensed source for the fresh-evidence-before-claims principle. See [LICENSE](LICENSE).
- `boat-cloandstyle3d/.agents/skills/verify/`: project-level `/verify`, `verify-this`, `create-verification-skill`, `maintain-verification-skill`, `.verify/before-after.mjs` D2 generator, and nested `<module>/.agents/skills/verify/SKILL.md` + `scripts/` runtime verifier architecture.

This repository adapts those patterns to `.agents/skills/verify/SKILL.md` at the repo root plus nested per-module `<module>/.agents/skills/verify/SKILL.md` files under `api/`, `site/`, and `tla/`.
