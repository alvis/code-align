# Code-align · The missing guide

**A reviewer can tell whether to repair the code or resolve a conflict in the team’s decisions.** The reviewer sees the missing file, restores it, then finds a ban that makes the same guide both required and forbidden.

The 90-second site film opens on the failed pull request. A reviewer looking at a single deleted file could easily overlook the unchanged package that still requires it. No time savings are assumed. The demo uses sample data, replayed command output and excerpts of actual generated Lean. It has no on-camera presenter. George from ElevenLabs narrates the film over original music.

## Watch and reproduce

| Time | Look for | Reproduce |
| --- | --- | --- |
| 0:00 | One deleted guide and an unchanged package | Compare the working tree with the main branch in the [quick start](https://code-align.alvst.chatgpt.site/docs/quick-start/). |
| 0:15 | The sentence becomes a package check | Open the [playground](https://code-align.alvst.chatgpt.site/#playground) and choose Checks. The sample repository defines entry point and guide once. |
| 0:22 | Git sees the entry point | Run the facts command shown on screen. |
| 0:27 | The missing guide fails the check | Compare fail.json and pass.json after restoring and staging the guide. |
| 0:39 | A new sentence forbids the guide | Select Conflict. The team must still allow the search package. |
| 0:54 | A concrete Lean program | Download Decision.lean and run it with Lean 4.37.1. The example has one conflict and no observed files. |
| 1:16 | Matching outcomes across implementations | Use the comparison command in the CLI checkout. The recorded run included 5,000 contradictions and 5,000 consistent cases. |
| 1:24 | The first step in a new repository | Install the preview and run code-align init. |

## Checks and limits

The example starts with a fresh local Git repository on each run. A new branch deletes the guide, stages a replacement and adds the ban. Two independent runs returned the same command output. The CLI version is e3eb030. The example proof came from the site converter. Lean confirmed both the general method and the concrete contradiction without axioms. The proof assumes the translation and observed facts are correct.

The take sheet passed its 90-second check. The finished film has 2,160 frames at 24 fps and 48 kHz stereo sound. The edited narration uses the first full read with new recordings for lines 4, 8 and 10. The screen shows the same words as the final narration. The initial visual pass identified a short hold on the repaired check. The final cut holds it longer and distinguishes file violations from conflicts between decisions. We reviewed the finished soundtrack separately. An external viewer study has not been conducted.

## Materials

The take sheet lists spoken lines, sources and time ranges in the final film. The captures directory holds the CLI reports, proof, and Lean output. Use the accompanying SRT for an editor that needs a separate caption file. Captions are already visible in the MP4.
