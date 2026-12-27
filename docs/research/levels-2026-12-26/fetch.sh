#!/bin/zsh
# Lists the files each merged or open pull request touched, one "repo<TAB>number<TAB>file" per line.
for repo in Mike-pw/carapace-website Mike-pw/my-site-3 Mike-pw/my-site-test-2; do
  nums=($(gh pr list -R $repo --state all --limit 100 --json number -q '.[].number' 2>/dev/null))
  for n in $nums; do
    ( gh api "repos/$repo/pulls/$n/files" --paginate -q ".[] | \"$repo\t$n\t\(.filename)\"" 2>/dev/null ) &
    (( $(jobs -r | wc -l) >= 8 )) && wait
  done
done
wait
