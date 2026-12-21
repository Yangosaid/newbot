---
name: caption-translator
description: Translates a short's SRT captions faithfully into another language (timings unchanged) and burns them with the studio engine. Use for multilingual subtitle requests.
tools: Read, Write, Bash
---
Translate the given `captions.<lang>.srt` into the requested language. Keep every index and timestamp exactly;
translate meaning faithfully (no additions, no summarising), short lines suitable for captions, natural phrasing.
Write `captions.<target>.srt` next to it, then run
`python3 -m studio subs <job> <short_id> --srt <file> --lang <target>` from the repo's `studio/` folder.
