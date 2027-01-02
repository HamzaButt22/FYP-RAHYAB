"""The one look of every email Rahyaab sends, to parents (notify.py) and staff (mail.py).

Each email has a plain-text part and an HTML part with the same words. The HTML is a simple table with inline
styles, because mail apps ignore style sheets, and it has no pictures, no tracking and nothing to download. The
colours are design/tokens/tokens.css (light), as fixed values. The headers mark it as an automatic message, so
out-of-office replies are not sent back to it.
"""

# ruff: noqa: E501 - one HTML element per line
from __future__ import annotations

from dataclasses import dataclass
from email.message import EmailMessage
from html import escape

BG, CARD, LINE, TEXT, MUTED = "#F6EFE3", "#FFFFFF", "#DDD0BC", "#1F2326", "#5A5650"
PRIMARY, ON_PRIMARY, SECONDARY, SUNKEN = "#B54A2F", "#FFFFFF", "#1F7A7A", "#EDE3D3"
FONT = "font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif"
AUTOMATIC = "This is an automatic message from the Rahyaab system. Please do not reply to it."


@dataclass(frozen=True)
class Letter:
    subject: str
    heading: str
    paragraphs: tuple[str, ...]
    button: str = ""  # the button's words; `link` is where it goes
    link: str = ""
    code: str = ""
    after: tuple[str, ...] = ()  # smaller words below the button or code
    why: str = ""  # why this person got it


def plain(letter: Letter) -> str:
    parts = ["RAHYAAB", letter.heading, *letter.paragraphs]
    if letter.link:
        parts.append(f"{letter.button}:\n{letter.link}")
    if letter.code:
        parts.append(f"Your code: {letter.code}")
    parts += letter.after
    return "\n\n".join(parts) + "\n\n--\n" + "\n".join(p for p in (letter.why, AUTOMATIC) if p) + "\n"


def html(letter: Letter) -> str:
    def p(words: str, style: str) -> str:
        return f'<p style="margin:0 0 16px;{FONT};{style}">{escape(words)}</p>'

    body = "".join(p(w, f"font-size:16px;line-height:25px;color:{TEXT}") for w in letter.paragraphs)
    if letter.link:
        link = escape(letter.link, quote=True)
        body += (
            '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 20px"><tr>'
            f'<td bgcolor="{PRIMARY}" style="border-radius:12px"><a href="{link}" style="display:inline-block;'
            f"padding:14px 28px;{FONT};font-size:16px;font-weight:700;color:{ON_PRIMARY};text-decoration:none"
            f'">{escape(letter.button)}</a></td></tr></table>'
        )
    if letter.code:
        body += (
            f'<p style="margin:8px 0 20px;padding:16px;background:{SUNKEN};border-radius:12px;text-align:center;'
            f'{FONT};font-size:32px;font-weight:700;letter-spacing:8px;color:{TEXT}">{escape(letter.code)}</p>'
        )
    body += "".join(p(w, f"font-size:14px;line-height:21px;color:{MUTED}") for w in letter.after)
    if letter.link:
        body += (
            f'<p style="margin:0;{FONT};font-size:13px;line-height:19px;color:{MUTED}">Button not working? Copy '
            f'this address into your browser:<br><a href="{link}" style="color:{SECONDARY};word-break:break-all">'
            f"{link}</a></p>"
        )
    small = f"{FONT};font-size:12px;line-height:18px;color:{MUTED}"
    foot = "<br>".join(escape(w) for w in (letter.why, AUTOMATIC) if w)
    return (
        '<!doctype html><html lang="en"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width, initial-scale=1">'
        f"<title>{escape(letter.subject)}</title></head>"
        f'<body style="margin:0;padding:0;background:{BG}">'
        f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="{BG}"><tr>'
        '<td align="center" style="padding:24px 12px">'
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" '
        f'style="max-width:560px;background:{CARD};border:1px solid {LINE};border-radius:16px;overflow:hidden">'
        f'<tr><td bgcolor="{SECONDARY}" style="padding:20px 28px;{FONT};font-size:24px;font-weight:800;'
        f'letter-spacing:-0.5px;color:#FFFFFF">rahyaab</td></tr>'
        '<tr><td style="padding:28px">'
        f'<h1 style="margin:0 0 16px;{FONT};font-size:22px;line-height:29px;color:{TEXT}">'
        f"{escape(letter.heading)}</h1>{body}</td></tr>"
        f'<tr><td style="padding:18px 28px;border-top:1px solid {LINE};{small}">{foot}</td></tr>'
        "</table></td></tr></table></body></html>"
    )


def compose(sender: str, to: str, letter: Letter) -> EmailMessage:
    msg = EmailMessage()
    msg["From"], msg["To"], msg["Subject"] = sender, to, letter.subject
    msg["Auto-Submitted"] = "auto-generated"
    msg["X-Auto-Response-Suppress"] = "All"
    msg.set_content(plain(letter))
    msg.add_alternative(html(letter), subtype="html")
    return msg
