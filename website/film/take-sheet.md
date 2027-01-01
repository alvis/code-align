# Code-align · The missing guide

90 seconds  ·  16∶9  ·  24 frames per second

## Script

| Line | Part | Say | Screen | Must see | Camera | Seconds | File | In | Out | Alternates |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | open | One file disappeared. Why did this pull request fail? | Review the failed pull request | Missing guide | card | 4.5 | code-align-narrated.mp4 | 0 | 4.5 |  |
| 2 | result | The search package is untouched. Its guide is gone. | Inspect the diff | The entry point is unchanged | screen | 4.5 | code-align-narrated.mp4 | 4.5 | 9 |  |
| 3 | path | Here's the team's decision. Every package with an entry point must have a guide. | Read CONTRIBUTING.md | The team requires a guide | screen | 6.5 | code-align-narrated.mp4 | 9 | 15.5 |  |
| 4 | path | Code-align generates the check. The package name links the two paths. | Inspect the generated check | Both names become search | screen | 6.5 | code-align-narrated.mp4 | 15.5 | 22 |  |
| 5 | path | Code-align reads tracked files from Git. Each path becomes a fact. | Run code-align facts file | The entry point exists | screen | 5.5 | code-align-narrated.mp4 | 22 | 27.5 |  |
| 6 | path | Compare against main. The entry point still exists, but its guide is missing. | Run code-align check --base main | Expected guide is absent | screen | 6.5 | code-align-narrated.mp4 | 27.5 | 34 |  |
| 7 | path | Restore the guide and stage it. Now the check passes. | Stage the guide and rerun the check | Check passed | screen | 5 | code-align-narrated.mp4 | 34 | 39 |  |
| 8 | path | Now add one sentence. No package may have a guide. | Add the decision in CONTRIBUTING.md | then never | screen | 5.5 | code-align-narrated.mp4 | 39 | 44.5 |  |
| 9 | proof | We have to allow the search package. That means its guide is now both required and forbidden. | Trace the three rules | Required and forbidden paths match | screen | 9.5 | code-align-narrated.mp4 | 44.5 | 54 |  |
| 10 | proof | The playground converts these decisions into a Lean program. Files become facts. | Match the fact to a Lean declaration | The entry fact is required | screen | 7 | code-align-narrated.mp4 | 54 | 61 |  |
| 11 | proof | Here, “some guide” requires the guide. In the second rule, “none” forbids it. | Compare the two rule heads | some guide and none | screen | 7.5 | code-align-narrated.mp4 | 61 | 68.5 |  |
| 12 | proof | Lean proves the decisions conflict. Even an empty repository has that contradiction. | Read the Lean results | One conflict with no files | screen | 7.5 | code-align-narrated.mp4 | 68.5 | 76 |  |
| 13 | proof | Your checks run locally in TypeScript, without AI. The results matched Lean on ten thousand test cases. | Compare the evaluators | All ten thousand outcomes agree | card | 8 | code-align-narrated.mp4 | 76 | 84 |  |
| 14 | ask | Pick one decision your team already reviews. Run code-align init. | Show the first command | code-align init | card | 6 | code-align-narrated.mp4 | 84 | 90 |  |

## Other wordings

| Line | Say |
| --- | --- |
| 1 | Why did deleting a guide break this check? |
| 1 | One file changed. The check turned red. |
| 14 | Begin with one team rule. Run code-align init. |
| 14 | Choose a check for your next pull request. Run code-align init. |
