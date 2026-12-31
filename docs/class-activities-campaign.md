# One activity for many classes, and one report (issue #1683)

For a school-wide activity such as a mivtza. It is an ordinary Class Activity: normal locks, normal Teacher approval, no points.

## What it adds
- **Picker:** one account may give **its own** activities to any class in use, up to 40 classes. A teacher's limit stays 20.
- **All classes report** (activity ⋯ menu): approved, waiting and sent back for every class, the school total, each class's acts, and a spreadsheet file. It only reads.

## Who
`teacherAddons/campaignOwner` in the live database holds that account's uid. Missing means nobody. No browser can read or write it.
It opens nobody else's activities, approvals, answers or saved work. Only a class's own staff can approve.
This is separate from `CLASS_ACTIVITIES_OWNER_EMAIL`, which is much wider and stays unset.

## How it counts
- Only an act a rebbi approved counts as approved. Taking an approval back takes it off.
- The same boy and act id in two classes is one act in the school total.
- Same boy, day and words under different act ids: shown as a possible repeat, still counted.
- A class that could not be read says so. It is never 0, the totals say "at least", and the file is not made.
- A class taken off the activity, or a boy who left, keeps his record. **Deleting the activity ends the report: use Archive.**

## Turning it on, and back
1. After the merge has deployed, set `teacherAddons/campaignOwner` to the uid. It works at once.
2. To switch off: delete that value. Activities already given stay with their classes; to stop one, press Hidden first.
3. To undo the code: revert the merge. An activity in more than 20 classes keeps working, but its file cannot be replaced or its classes changed; Hidden and Archive still work for a teacher account.

A named read-only director is not built. It would need its own approval.
