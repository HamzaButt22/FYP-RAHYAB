# FYP diagrams

Each diagram is a pair: `.drawio` (edit it in draw.io) and `.svg` (the picture). Export the SVG again after an edit.

## January 2027: what the app does now

| Diagram | What it shows |
|---|---|
| [System architecture](rahyaab-architecture.svg) | The student app, staff dashboard and parent pages talk to one API. A separate jobs worker sends messages. Providers are dashed because no account is set up yet |
| [Student enrolment](rahyaab-enrolment-flow.svg) | From the class code to a saved student, with each check and what the student is told when one fails |
| [Game lifecycle](rahyaab-game-lifecycle.svg) | Play, Home, Resume, Restart and Skip, and the two completion checks before a recommendation |
| [Parental consent](rahyaab-consent-sequence.svg) | Who sends what to whom, from the teacher's request to the parent's answer. Names appear only after the one-time code |
| [Recommendation and sharing](rahyaab-recommendation-sharing.svg) | How a result is made (Pearson match in `path_fit()`, top three, Plan B), approved by a teacher or automatically, and sent to the parent |
| [ER diagram, January 2027](rahyaab-erd-2027.svg) | The five new tables, the changed tables with their new columns, and how they join the older ones. Key columns only |
| [Class list cache](rahyaab-caching.svg) | When a kept list is used and how a change in the database makes it out of date at once |

## FYP-I report (December 2026)

These match the submitted report and were left as they are: `rahyaab-high-level-modules`, `rahyaab-activity-diagram`, `rahyaab-use-case-diagram`, `rahyaab-ssd-student`, `rahyaab-ssd-teacher`, `rahyaab-ssd-school-admin` and `rahyaab-erd` (22 tables). Where they differ from the set above, the newer set is right about the app.
