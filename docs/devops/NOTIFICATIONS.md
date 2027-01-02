# Emails to parents: setting up

Rahyaab sends parents three kinds of message: a request for their OK, a one-time code, and "a report is ready". Requirement: FR-123. Code: `backend/api/src/rahyaab_api/notify.py`; the jobs worker sends them.

**Status (2 Jan 2027):** email is the only channel; SMS and WhatsApp were removed. The queue, links, codes, statuses and retries are built and tested with a recording sender and with the local inbox. **No real email to a parent has been sent**, because the project has no mail account. Test it with your own address before using it with families.

**Consent needs no code (2 Jan 2027).** The consent email holds a private link that opens the form directly. Whoever holds that link can answer, so it works for a limited time, once, and sending again ends the old one. A shared report still asks for a 6-digit code sent to the same address.

**No parent email saved?** The dashboard says the address is missing and sends nothing. It shows no address and no reason from inside the system.

## What to set (`infra/docker/.env`, never in Git)

| Channel | Variables | You need |
|---|---|---|
| Email | `SMTP_URL`, `MAIL_FROM` | A mail account. `smtp://user:password@host:587` (STARTTLS) or `smtps://…:465`. Staff emails use the same one |

Also set `PARENT_LINK_BASE` to the public https address, and restart the `jobs` service.

**On your own computer:** open **http://localhost:8025** (Mailpit). It shows every staff email and every email to a parent. `python tools/dev.py up` starts it, and its messages are gone when it stops. Behind it, `MAIL_TRANSPORT=log` writes every message to the worker's log instead of sending it, and `MAIL_PREVIEW` gives Mailpit a copy. The dashboard then says "Test mode". Outside development and test the worker refuses to start with it.

## What the statuses mean

| Status | Meaning |
|---|---|
| queued | Waiting for the worker |
| sent | The provider took it. Not proof that the parent read it |
| failed | Refused, or no luck after 5 tries (15 s, 1, 5 and 15 minutes apart) |
| not_configured | No provider for this channel. Nothing was sent |
| dev_log | Written to a developer's log only |
| cancelled | Stopped before it was sent |

With no provider set up, the dashboard says so, and nothing is shown as sent. Staff can send again from the class page; that makes a new link and ends the old one.

## Privacy

- A message names no student, school or result.
- The link or code is encrypted in the queue, opened only to send it, and removed afterwards. Links and codes are stored only as hashes.
- Links, codes and addresses are not written to the log, except with `MAIL_TRANSPORT=log` on a developer's computer.
- The mail company sees the parent's address and the message. It gets no student data, but it is a new outside company: add it to the privacy policy and the DPIA, and get the ethics office's OK, before real use (ADR-0007, ADR-0018).
