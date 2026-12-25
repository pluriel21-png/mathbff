#!/usr/bin/env bash
# Re-creates the third-party skills in .github/skills from pinned commits.
# To update a skill: change its commit below, run this script, then review the diff
# before committing: agents follow these files as instructions.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
skills="$root/.github/skills"
licenses="$root/.github/licenses"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

fetch() { # id repository commit
  git init -q "$tmp/$1"
  git -C "$tmp/$1" fetch -q --depth 1 "https://github.com/$2.git" "$3"
  git -C "$tmp/$1" checkout -q FETCH_HEAD
}

# The directory name must equal the `name` in SKILL.md, or the skill does not load.
skill() { # name source-directory
  rm -rf "${skills:?}/$1"
  mkdir -p "$skills/$1"
  cp -R "$tmp/$2/." "$skills/$1/"
}

fetch superpowers obra/superpowers 522986dabe61efd8bee711a6ffe30df679cf6195
fetch awesome github/awesome-copilot 72b50b3a8e3730d0d4f715cb8202740894414f74
fetch anthropic anthropics/skills 719bc4d770751e89b8937629f83a2f87bcdef070
fetch vercel vercel-labs/agent-skills 18e8440f8e9eebe072fe1617bf19af957e942a97
fetch cce nodnarbnitram/claude-code-extensions 35e7f7deae689e12b94f9c242b8f59efe0f66476
fetch playwright microsoft/playwright-cli e21cc1fbaaff0f57dedc4e1a07f174978f729403
fetch rust leonardomso/rust-skills 0e94a9e517cb2539bfd30694f5d785f610c27374

mkdir -p "$skills" "$licenses"

for name in test-driven-development systematic-debugging verification-before-completion receiving-code-review; do
  skill "$name" "superpowers/skills/$name"
done
for name in security-review test-gap-audit github-actions-hardening; do
  skill "$name" "awesome/skills/$name"
done
skill frontend-design anthropic/skills/frontend-design
skill vercel-react-best-practices vercel/skills/react-best-practices
skill tauri-v2 cce/plugins/cce-tauri/skills/tauri-v2
skill playwright-cli playwright/skills/playwright-cli

# Only the parts of rust-skills that the skill itself uses.
rm -rf "${skills:?}/rust-skills"
mkdir -p "$skills/rust-skills"
cp -R "$tmp/rust/SKILL.md" "$tmp/rust/rules" "$tmp/rust/references" "$skills/rust-skills/"

cp "$tmp/superpowers/LICENSE" "$licenses/superpowers.txt"
cp "$tmp/awesome/LICENSE" "$licenses/awesome-copilot.txt"
cp "$tmp/cce/LICENSE" "$licenses/claude-code-extensions.txt"
cp "$tmp/playwright/LICENSE" "$licenses/playwright-cli.txt"
cp "$tmp/rust/LICENSE" "$licenses/rust-skills.txt"

echo "Skills installed in $skills"
