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
- Only one can ever be made. Its id is reserved first (`teacherAddons/campaignActivity`) and the server never gives it up.
  - Everything, with the mark `done`, is saved in one all-or-nothing write. If the answer to that write is lost, the server looks: if it is all there, the upload worked.
  - If it cannot tell, it says so, and no other try can start for 5 minutes (a request lives 2 at most). The next try uses the same id, so a save that arrives late is the same activity, never a second one. In that rare case it also sets the title, classes and Shown again as they were at the upload.
  - A reservation or record that does not match the grant is never overwritten. The site owner has to look at it by hand.
- Nobody can delete it, replace its file or reset its saved work, so the report stays whole. Hide and Archive work.
- Only this account can take a class off it, or put back an approved class. `teacherAddons/campaignHistory` keeps every class it was given to, so its acts stay in the report.

## How it counts
- Only an act a rebbi approved counts as approved. Taking an approval back takes it off.
- The same boy and act id in two classes is one act in the school total.
- Same boy, day and words under different act ids: shown as a possible repeat, still counted.
- A class that could not be read says so. It is never 0, the totals say "at least", and the file is not made.

## Checking it on staging
Both checks make 23 made-up sections of their own school with their own grant, and remove exactly those afterwards, also after a failure. They stop before making anything if staging does not have this code, or already has a mivtza.
- GitHub, browsers, public sample file: `gh workflow run staging-browser-tests.yml --ref <branch> -f branch=<branch> -f specs="class-activities-campaign.spec.ts"`
- This computer, no browser, also with the private file: `node scripts/staging-mivtza-check.cjs run --file <file>`. If a run was cut off: `node scripts/staging-mivtza-check.cjs clean <run>`.
`tests/staging-mivtza-check.test.cjs` runs the same steps on a pretend school, stopping at every call to prove the cleanup.

## Turning it on, and back
1. After the merge has deployed, the owner's grant is written. It works at once.
2. To stop the mivtza: Hidden, which stops it for every class.
3. To take the permission away: delete `teacherAddons/campaign`. The activity stays with its classes, so press Hidden first if it should stop.
4. To undo the code: Hidden first, then revert the merge. All acts stay stored, but the central report and the protection against deleting go away.

A named read-only director is not built. It would need its own approval.
