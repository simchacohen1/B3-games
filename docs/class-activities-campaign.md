# The mivtza: one approved activity for the approved classes, one report (issue #1683)

It is an ordinary Class Activity: normal locks, normal Teacher approval, no points. This adds one page, **Mivtza: all classes**, for one account:
1. Upload the approved file once, to every approved class or to none.
2. Afterwards, a read-only report: approved, waiting and sent back for each class, the school total, each class's acts, and a spreadsheet file.

## The grant (live database, server only)
`teacherAddons/campaign` = `{uid, schoolId, classes: {<class id>: true}, sha256}`: who, which school, exactly which classes, exactly which file.
Missing or odd = nobody. No browser can read or write it. The server also checks at that moment that each class is in use, in that school, in B2–B6 and not a test class.
If one is not, nothing is uploaded and the page names it.

It opens nothing else: not another activity of the same account, no other class, and no approvals, answers or saved work. Only a class's own staff approve.
It is separate from `CLASS_ACTIVITIES_OWNER_EMAIL`, which is much wider and stays unset. Teachers' own uploads and their limit of 20 are unchanged.

## The activity
- Only one can ever be made (`teacherAddons/campaignActivity`).
- Nobody can delete it, replace its file or reset its saved work, so the report stays whole. Hide and Archive work.
- Only this account can take a class off it, or put back an approved class. `teacherAddons/campaignHistory` keeps every class it was given to, so its acts stay in the report.

## How it counts
- Only an act a rebbi approved counts as approved. Taking an approval back takes it off.
- The same boy and act id in two classes is one act in the school total.
- Same boy, day and words under different act ids: shown as a possible repeat, still counted.
- A class that could not be read says so. It is never 0, the totals say "at least", and the file is not made.

## Turning it on, and back
1. After the merge has deployed, the owner's grant is written. It works at once.
2. To stop the mivtza: Hidden, which stops it for every class.
3. To take the permission away: delete `teacherAddons/campaign`. The activity stays with its classes, so press Hidden first if it should stop.
4. To undo the code: Hidden first, then revert the merge. All acts stay stored, but the central report and the protection against deleting go away.

A named read-only director is not built. It would need its own approval.
