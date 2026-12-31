# Meldbot

## Language

- Write commit messages, pull request titles and descriptions, and code comments in English.
- Start commit and pull request titles with a conventional prefix (`feat:`, `fix:`, `ci:`, `refactor:`…). Releases and the changelog are built from `feat:` and `fix:`.

## Squash merges

- Include the prefix in the PR title from the first proposal. Use `feat:` for features, `fix:` for bug fixes and `!` before the colon for breaking changes.
- Before merging, read the current PR title and verify that the squash commit subject will carry the correct prefix. GitHub can use the PR title even when the branch commit already has the right prefix.
- If the prefix is missing or incorrect, pause the merge and get approval for the corrected title. After merging, verify the resulting commit subject on `main`.

## Tests

- Do not run tests locally on the VPS: no `npm test`, `npm run coverage` or `node --test`, not even for a single file. Several threads share its disk and CPU, and parallel test runs stall all of them.
- Verify changes through CI on GitHub instead: commit, push the branch and read the checks on its pull request. CI runs for pull requests and for `main`, so a push to a branch without a pull request tests nothing. For such a branch, start it with `gh workflow run ci.yml --ref <branch>`.
- Follow the checks of the latest commit until they finish. If one fails, read its log, fix the cause and push again. Do not report a change as tested before CI has passed.
