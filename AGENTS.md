# Meldbot

## Language

- Write commit messages, pull request titles and descriptions, and code comments in English.
- Start commit and pull request titles with a conventional prefix (`feat:`, `fix:`, `ci:`, `refactor:`…). Releases and the changelog are built from `feat:` and `fix:`.

## Squash merges

- Include the prefix in the PR title from the first proposal. Use `feat:` for features, `fix:` for bug fixes and `!` before the colon for breaking changes.
- Before merging, read the current PR title and verify that the squash commit subject will carry the correct prefix. GitHub can use the PR title even when the branch commit already has the right prefix.
- If the prefix is missing or incorrect, pause the merge and get approval for the corrected title. After merging, verify the resulting commit subject on `main`.
