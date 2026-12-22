#!/usr/bin/env bash
set -euo pipefail

# Build a separate history containing only the contents of dist/. No force pushes.
test -s dist/index.html
branch=refs/heads/porkbun
live=$(git ls-remote origin refs/heads/main | cut -f1)
if [[ "$live" != "$GITHUB_SHA" ]]; then
  echo "A newer main commit is available. Skipping stale deployment."
  exit 0
fi
git add --force -- dist/
tree=$(git write-tree --prefix=dist/)
set --
if [[ -n "$(git ls-remote origin "$branch")" ]]; then
  git fetch --no-tags --depth=1 origin "$branch"
  parent=$(git rev-parse FETCH_HEAD)
  if [[ "$(git rev-parse "$parent^{tree}")" == "$tree" ]]; then
    echo "The site is already up to date."
    exit 0
  fi
  set -- -p "$parent"
fi
commit=$(git -c user.name='github-actions[bot]' \
  -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
  commit-tree "$tree" "$@" -m "Deploy Unit Studio from $GITHUB_SHA")
git push origin "$commit:$branch"
