# ADR-0019: Show class stages around the original recommender, and ask parents by email

| | |
|---|---|
| **Status** | Accepted for development. **Not for real students until the approvals in ADR-0018 are in place** |
| **Date** | 2027-01-02 |
| **Deciders** | Hamza Butt (team review pending: Zahid Bashir, Daniyal Sarwar; supervisor Zeeshan Ali to be informed) |
| **Requirements** | FR-50, FR-99, FR-121 to FR-123, FR-127 to FR-129 |
| **Changes** | ADR-0018: messages go by email only, and a consent link opens without a one-time code |

## Context

A second copy of the project had class-by-class guidance, calmer error handling and a simpler parent flow. It had also changed the recommendation formulas and removed the trained interest model, Skill Labs, paper slips, individual sign-up and the counsellor panel. We wanted the additions without those losses.

## Decision

- **The original recommender stays.** The trained interest model, the Pearson match, the weights, the rules and their version names are unchanged. Tests compare 240 made-up students with the earlier version.
- **Class stages sit around it** (`stages.py`, `stages.json`): class 8 explores areas, 9 picks subjects, 10 picks a stream, 11 continues the stream, 12 gets a summary and courses. An interest area uses its best-ranked original path. Class 12 names no degree, university, admission or merit rule.
- **Nothing is assumed.** A student may join in any class. What they study is stored only when they say it (`academic_record`); an earlier suggestion is never read as a choice.
- **Email is the only way to write to parents.** SMS and WhatsApp are removed. Phone numbers typed before this stay stored and encrypted, and are not used.
- **The consent link opens the form at once.** A shared report still needs a 6-digit code.
- **Kept:** Skill Labs, paper slips, individual sign-up with a family link, the counsellor panel.

## Consequences

- **Good:** each class sees advice it can use, and results can still be compared with earlier ones.
- **Cost, consent:** whoever holds the consent email link can read the student's name, roll number, class and school, and can answer for the parent. It works once, for a limited time, and a new request ends the old link. The ethics office must accept this.
- **Cost, email:** one email address belongs to one person. Two children in the school cannot share one parent address yet. Families without email use the paper form.
- **Cost, areas:** an area with more paths inside it has more chances to rank high.

## Alternatives considered

- **The second copy's new formulas:** rejected. They replace the original model and were never compared with real students.
- **An average interest profile per area:** rejected. It is a second formula beside the original one.
- **A one-time code on the consent link too:** safer, and still possible (`parent_otp.py`). Left out because the code goes to the same inbox as the link.
