# ADR-0018: Keep names, roll numbers and parent contacts (encrypted) and ask parents online

| | |
|---|---|
| **Status** | Accepted for development. **Not for real students until the approvals below are in place** |
| **Date** | 2027-01-01 |
| **Deciders** | Hamza Butt (team review pending: Zahid Bashir, Daniyal Sarwar; supervisor Zeeshan Ali to be informed) |
| **Requirements** | FR-116, FR-120 to FR-126 |
| **Changed by** | ADR-0019 (2 Jan 2027): email is the only message channel, and a consent link opens without a code |
| **Changes** | ADR-0011 (a nickname only) for the school path; adds message providers under the limits of ADR-0007 |

## Context

Teachers could not match nicknames to their class register, and the paper consent slip is slow. The project now asks for a real name and a roll number at enrolment, consent by a private link, and results sent to the parent. On 6 December 2026 real names had been considered and rejected, so this record says what changed and what protects the data.

## Decision

- **Name and roll number.** A student who joins with a class code types both. The nickname is optional. Students on their own (individual path) still give no name.
- **Who sees a name:** the student, staff of that school with access to the class, and the parent after a one-time code. Names are left out of research exports, logs, messages and games.
- **Encryption.** Names, class codes (the viewable copy), parent phone numbers and emails are encrypted before they reach the database (envelope encryption, the key outside the database). Codes, links and one-time codes are stored as hashes.
- **Parent contacts are typed by staff** from the school's records, never by the student. The API can write a contact and show its last characters; only the jobs worker can open it, to send a message.
- **Consent by link.** One private link per student. It shows nothing about the student until a 6-digit code, sent to the contact on record, is typed. An answer cannot be changed; a new request is a new record.
- **Messages.** One interface, three channels: SMTP email, and SMS and WhatsApp through Twilio. All are off until an account is set up, and the dashboard then says "not sent". A message names no student.
- **Paper forms stay** for families without a phone or an email address.

## Consequences

- **Good:** teachers recognise their students, consent is quicker and has a history, and nothing was removed from the paper path.
- **Cost:** a leak would now expose names. Twilio (or the email provider) would be a new processor outside Pakistan and would hold a parent's number and the message text.
- **The name is sent when the student joins, before the parent has agreed.** It has to be: the teacher needs it to ask the right parent. A profile without consent is still deleted after 30 days. Reviewers must accept this point, because earlier documents promise that nothing leaves the phone before consent.

## Needed before real students use it

1. Ethics approval for the changed data and for consent by link, with the new wording of Forms A and B (`docs/ethics/CONSENT_FORMS.md`).
2. The privacy policy and DPIA reviewed again.
3. The schools' agreement to type parent contacts into the system.
4. A processor agreement with each message provider that is switched on.
5. The digital notice text (marked DRAFT in the code) approved.

## Alternatives considered

- **Keep nicknames, and let the teacher keep a paper list:** the old design. Safest, but teachers cannot read the dashboard without the list.
- **Roll number only:** less exposure, but a parent could not see which child a request is about.
- **The student types the parent's number:** quicker, but a student could type their own.
