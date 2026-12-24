# To-do list (TODO.md)

Carma gets a daily email listing the open items in `TODO.md` at the root of every active project, along with its open issues and pull requests. The email job reads `TODO.md` from the default branch on GitHub, so commit it.

**On your next run in this repository, before anything else:** if `TODO.md` doesn't use checkboxes yet, or doesn't exist, build it. Collect the open items: unchecked boxes in docs, release blockers, known issues, worthwhile `TODO`/`FIXME` comments, work left half done, and anything an existing `TODO.md` already lists. Check each one in the code and drop it if it's done or no longer relevant. Write each item as one line, `- [ ] what to do`, most important first, with a `file:line` pointer where that helps. `##` headings for groups are fine. Only `- [ ]` lines reach the email.

**From then on, keep it current as you work:** tick or delete an item when it's done, and add one whenever you leave something unfinished, find a bug you don't fix, or Carma mentions something to do later. Don't write secrets or customers' personal details in it; it goes out by email.

**Benched items:** when an item is still to do but can't be acted on yet (waiting on someone else, an outside review, or another project's release), move it to a `## Benched` section at the end of `TODO.md` instead of leaving it with the open items. Keep its line word for word and put the reason on the next line, indented and without a checkbox, saying what it waits for and since when: `  Benched: waiting for Google's review (since 2026-12-22)`. Benched items stay out of the email and don't count as done. Move an item back up as soon as it can be acted on, and check the Benched section whenever you work in the repository.
