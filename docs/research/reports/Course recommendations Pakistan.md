# Course recommendations for Pakistani students (class 8–12)

| | |
|---|---|
| **Question** | Which courses should Rahyaab suggest to students, why, and can the app track progress and check what they learned? |
| **For** | Course suggestions (proposed FR-109 to FR-114, `docs/architecture/rfc/RFC-0006-course-suggestions-and-learning-checks.md`) |
| **Checked** | 9 Dec 2026 (web search of providers' own sites first, then news and partner pages) |
| **Data** | `design/game/frameworks/courses.json`, checked in CI by `tools/check_courses.py` |
| **Status** | Second round (top universities and profile tags added 9 Dec 2026). Every fact below carries its source; facts from news or blogs are marked *reported* and need a check with the provider before the pilot |

## 1. Summary

1. **Age matters most.** Most Pakistani government and NGO skills programmes are for **18 and over, or after Matric**:
   - NAVTTC (reported age limits of 18–30, 18–40 or 18–45, depending on the programme);
   - PSDF (18–35 in general; women's tracks 19–40);
   - TEVTA (Matric needed);
   - SMIT (Matric and a laptop for some courses).
   
   For a class 8–12 student they are **"for later"** options. What a 13–17-year-old can **start now** is mostly free online learning:
   - Khan Academy Pakistan, Sabaq, Code.org, PhET, British Council LearnEnglish Teens;
   - IBM SkillsBuild for high school (ages 13–18), CS50 (suggested for ages 12 and up);
   - girls' programmes such as Technovation Girls (ages 8–18);
   - school-arranged physical training (Red Crescent first aid, NCA summer camp).
2. **Free first.** Every "start now" suggestion in the first data set is free. Paid options (LUMS Summer School, paid certificates) are listed only as "costs money" and never ranked first.
3. **No provider lets Rahyaab read a student's progress.**
   - Khan Academy closed its public API in 2020. Teachers use Khan's own class reports instead.
   - British Council LearnEnglish Teens has no progress tracking at all.
   - Badge sites (Credly, used by Cisco and IBM) can be verified publicly, but a badge shows the learner's **real name**. Rahyaab is nickname-only (ADR-0011), so it must not collect badges or certificates.
   
   **So Rahyaab tracks progress in three honest ways** (RFC-0006):
   - the student's own "started / finished" marks;
   - a teacher's or parent's confirmation;
   - **its own short checks** (questions at three depths, plus practical tasks).
   
   The checks measure what the student knows now, whatever course they took. That works the same for online and physical courses.
4. **No gender filtering.** Rahyaab does not ask for gender. Courses are suggested by path fit only. Girls-only programmes (Technovation Girls, PSDF women's tracks) are labelled "for girls" and shown to everyone, so the student decides. "Online, from home" is a filter, because travel can be harder for some students, girls especially.

## 2. Rules for including a course

| Rule | Why |
|---|---|
| A **credible provider**: government body, university, registered NGO or trust, or a well-known education non-profit or company | Students and parents must be able to trust the suggestion |
| A **source on the provider's own site** (`primary`); news or partner pages only as `reported`, which tells the student who to ask | Same honesty levels as `streams.json` (NFR-03) |
| A **last-checked date**, at most 12 months old | Programmes, batches and fees change every year |
| **Who can start**: minimum age and class, or "after Matric" | Most skills programmes are 18+ |
| **Cost**: free, free to learn with a paid certificate, or paid | Most students cannot pay |
| **Mode**: online, physical (cities), or both | Physical access differs by city and by family |
| **Language**: English, Urdu or both | Grade 6 English is the app's level (ADR-0016) |
| **Linked to paths** in `streams.json`, so a suggestion follows the student's results | "Why this course" is always "because of your path" |
| **No tracking links**: plain links, no referral codes, nothing about the student sent | ADR-0007 (no third parties receive student data) |

**Excluded for now:**
- **Udemy:** 18+; a minor's account must be opened and run by a parent, and most courses are paid.
- **Unnamed YouTube channels:** quality and advertising cannot be checked. YouTube appears only as a provider's own official channel, for example Virtual University (`youtube.com/vu`).
- **Coursera:** listed only as a platform note. It is 13+, under-18s need a parent or guardian involved, and certificates are paid.

## 3. What a class 8–12 student can start now

| Course or programme | Provider (type) | Cost | Mode | Ages | Paths it supports | Source | Level |
|---|---|---|---|---|---|---|---|
| Khan Academy Pakistan: maths and science on the national curriculum | Khan Academy (non-profit) | Free (Khanmigo AI tutor is paid, for schools) | Online | Grades 1–12 | All science, ICS, engineering, medicine | [khanacademypakistan.org](https://khanacademypakistan.org/faqs/) | primary |
| Sabaq: 14,000+ video lessons and tests, Urdu, up to FSc and O Level; offline "Sabaq Lite" for schools | Sabaq Foundation (non-profit trust) | Free | Online, offline for schools | K–12 | All school subjects incl. accounting | [sabaq.pk](https://sabaq.pk/aboutus.php) | primary |
| Code.org middle and high school computer science | Code.org (non-profit) | Free | Online | Middle and high school | Computer science, ICS, IT | [code.org](https://code.org/educate/curriculum/middle-school) | primary |
| CS50x Introduction to Computer Science | Harvard University via edX | Free to learn, free CS50 certificate; paid edX certificate | Online | "12 and up" suggested | Computer science, ICS (best for class 11–12) | [cs50.harvard.edu](https://cs50.harvard.edu/x/faqs/) | primary |
| freeCodeCamp certifications | freeCodeCamp (non-profit) | Free | Online | Age rule not found: check terms | Computer science, IT | [freecodecamp.org](https://www.freecodecamp.org/news/freecodecamp-certifications/) | primary |
| IBM SkillsBuild for High School Students (AI, cybersecurity, data, workplace skills) | IBM | Free, digital credentials | Online | 13–18 | Computer science, IT, business | [skillsbuild.org](https://skillsbuild.org/faq) | primary |
| Cisco Networking Academy, Skills for All introductory courses | Cisco | Free, self-paced | Online | Age not confirmed: check terms | ICS, IT, DAE, engineering technology | [cisco.com](https://www.cisco.com/site/us/en/learn/training-certifications/training/netacad/index.html) | primary |
| PhET interactive simulations (virtual labs in physics, chemistry, biology, maths) | University of Colorado Boulder | Free (CC BY 4.0); offline installer | Online, offline | All | All science and engineering | [phet.colorado.edu](https://phet.colorado.edu/en/help-center/running-sims/tablet) | primary |
| HHMI BioInteractive virtual labs and data activities | Howard Hughes Medical Institute | Free | Online | High school | Pre-medical, biology, nursing, pharmacy, agriculture | [AVID listing](https://www.avid.org/digital-tools/biointeractive) | reported |
| LearnEnglish Teens (reading, writing, listening, speaking; free level test) | British Council | Free, no account needed | Online | 13–17 | Every path | [learnenglishteens.britishcouncil.org](https://learnenglishteens.britishcouncil.org/frequently-asked-questions) | primary |
| Technovation Girls: build an app for a local problem in a team, 12 weeks | Technovation, run in Pakistan by Pakistan Science Club | Free | Online with mentors | Girls 8–18 | Computer science, ICS, business, engineering | [paksc.org](https://paksc.org/?p=9233) | primary (season dates change) |
| National Financial Literacy Programme for Youth (adolescent track) | State Bank of Pakistan / NIBAF | Free | Classroom and e-learning, 45 districts | 13–17 track | Commerce, business, accounting | [nibaf.sbp.org.pk](https://nibaf.sbp.org.pk/nflpy.html) | primary |
| Modern Art & You (4 weeks) | Museum of Modern Art | Free | Online | Not stated | Arts and design, fine arts, media, humanities | [go.moma.org](https://go.moma.org/moma-course/coursera) | primary |
| Virtual University lectures (6,000+ on YouTube) and free short online courses | Virtual University of Pakistan (public university) | Free | Online | Best for class 11–12 | Most university paths | [propakistani.pk](https://propakistani.pk/2026/09/03/virtual-university-opens-registration-for-free-online-courses/) | reported |
| First aid training in schools and colleges | Pakistan Red Crescent Society | Arranged by the school | Physical | School students | Medicine, nursing, pharmacy, health technology | [prcs.org.pk](https://prcs.org.pk/first-aid-2/) | primary |
| NCA summer camp: drawing, painting, sculpture, video, graphic design (2 weeks) | National College of Arts (public) | Fee not found | Physical: Lahore, Islamabad, Rawalpindi | School students | Arts and design, fashion, media | [nca.edu.pk](https://www.nca.edu.pk/prospectus/summer-camp-course-outline-17-6-25.pdf) | primary (2025 outline) |
| LUMS Summer School, secondary programme | Lahore University of Management Sciences | **Paid**: PKR 80,000 programme fee listed for 2026, the same page also says "TBA"; hostel extra | Physical: Lahore | O Level, Matric, IB MYP | Business, social sciences, computer science | [summer.lums.edu.pk](https://summer.lums.edu.pk/course-details.php?cid=169) | primary (fee unclear) |

## 3b. Top universities (class 11–12, some with a parent's help)

Added on 9 Dec 2026 (second round). These are university-level courses, so the app shows them as "start now" only from class 11 (Python for Everybody and Elements of AI from class 9), and ranks them lower for younger students (RFC-0006 §2).
- **Coursera and edX:** not for under 13.
  - Coursera needs a parent or guardian involved for under-18s.
  - edX's rule for ages 13–17 was not found on its support page.
  - Each card says to ask a parent to help sign up.

| Course | University | Cost | Ages / class | Paths | Source | Level |
|---|---|---|---|---|---|---|
| MIT OpenCourseWare (lecture videos, notes, past exams; no sign-up, no certificate) | MIT | Free | Class 11+ | Engineering, medicine, sciences, computing | [ocw.mit.edu](https://www.ocw.mit.edu/pages/get-started) | primary |
| 6.0001 Introduction to Computer Science and Programming in Python | MIT | Free | Class 11+ | Computing, engineering | [ocw.mit.edu](https://ocw.mit.edu/courses/6-0001-introduction-to-computer-science-and-programming-in-python-fall-2016/) | primary |
| CS50's Introduction to AI with Python (after CS50x or Python) | Harvard | Free; paid edX certificate | 13+, class 11+ | Computing | [cs50.harvard.edu/ai](https://cs50.harvard.edu/ai/) | primary |
| Justice (Michael Sandel) | Harvard, on edX | Free to audit; certificate paid | 13+ (edX), class 11+ | Law, social sciences, humanities, education, media | [harvardonline.harvard.edu](https://www.harvardonline.harvard.edu/course/justice) | primary |
| Introduction to Psychology (Paul Bloom) | Yale | Free (also on YouTube) or USD 49 certificate | 13+ with a parent on Coursera, class 11+ | Social sciences, education, medicine, nursing | [online.yale.edu](https://online.yale.edu/courses/introduction-psychology) | primary |
| Financial Markets (Robert Shiller, Nobel Prize) | Yale | Free to audit or USD 49; audit may not always be offered | 13+ with a parent, class 11+ | Commerce, business, accounting | [online.yale.edu](https://online.yale.edu/courses/financial-markets) | primary |
| Code in Place (live small-group Python) | Stanford | Free, by application once a year | Official terms: "old enough"; other sites say 16+ | Computing | [codeinplace.stanford.edu](https://codeinplace.stanford.edu/) | primary (age: ask) |
| Elements of AI (no maths or coding) | University of Helsinki | Free | Open to everyone, class 9+ | Computing, IT, business, social sciences | [elementsofai.com](https://www.elementsofai.com/) | primary |
| Python for Everybody (free videos, book, exercises) | University of Michigan | Free on py4e.com | Class 9+ | Computing, IT | [py4e.com](https://www.py4e.com/) | primary |

**Not added:**
- **Stanford Online High School:** paid and selective.
- **Stanford's free middle school programme:** US students only.
- **Stanford courses on edX:** free to audit, but no single course was checked yet.

## 3c. How suggestions are personalised

Each course carries profile tags (interest types, level, style, certificate, courses to do first). The phone ranks them for each student (RFC-0006 §2). Example from the tests, two Pre-Medical students:

| Student | First suggestions |
|---|---|
| Class 11, Investigative and Realistic, values independence | PhET simulations, MIT OpenCourseWare, Khan Academy Pakistan |
| Class 9, Social and Artistic, values working with people | Khan Academy Pakistan, Red Crescent first aid, Sabaq (first aid ranks highest, but its fee is not published, so a free course is shown first; MIT OpenCourseWare moves to "later") |

## 3d. Review of a 42-course list from Google search and Gemini (9 Dec 2026)

The user brought a 42-course list made with Google search and Gemini. Each new item was checked on the provider's own site where possible.

**Already in `courses.json` (no change):**
- Code.org; freeCodeCamp (both certifications); Harvard CS50x and CS50 AI; IBM SkillsBuild; Cisco NetAcad (cybersecurity and networking);
- Bano Qabil; DigiSkills (AI, WordPress, UI/UX, e-commerce); NAVTTC (AI, cloud, cyber, solar PV); TEVTA (PLC); Technovation Girls;
- HHMI BioInteractive; Red Crescent first aid; Sabaq; PhET; MIT OpenCourseWare (calculus, mechanics); Virtual University (calculus);
- SBP NFLP-Y; Yale Financial Markets; NCA summer camp; MoMA (we list its free "Modern Art & You"); LearnEnglish Teens; LUMS Summer School.

**Claims in that list that the sources do not support:**
- **CS50x and CS50 AI:**
  - not "Advanced": CS50x is for beginners and suggested for ages 12 and up;
  - CS50 gives a **free** certificate; only the edX one is paid.
- **Code.org certificates:** no official certificate for finishing a whole course was found (only for single activities).
- **Bano Qabil:** "PKR 3,000 refundable deposit" and "age 14+" were not found on any source.
- **NCA, Technovation and Red Crescent certificates, and the NCA "nominal fee":** not found.
- **University of London, Introduction to English Common Law:** a free audit was not confirmed; the listings show it as part of paid Coursera Plus.
- **The RIASEC codes in the list:** these are the model's opinion. Rahyaab sets its own profile tags.

**Added (8; 41 courses in total):**

| Course | Why it is worth it | Notes |
|---|---|---|
| Khan Academy (global): economics, finance, advanced science | Free, high quality; covers I.Com economics and A Level / MDCAT-level science that Khan Pakistan does not | Teacher class codes |
| Tinkercad (Autodesk) | Free 3D design and Arduino circuit simulation in the browser: practical engineering for class 8–10 | Under 13: parent approval or a teacher's class ([Autodesk terms](https://www.autodesk.com/company/legal-notices-trademarks/terms-of-service-autodesk360-web-services/terms-of-service-for-tinkercad)) |
| Autodesk Education (Fusion, AutoCAD) | Industry software free for students; good for engineering, DAE and architecture | Needs proof of being a student (a school document checked by SheerID) or a teacher's plan; class 11+ ([eligibility](https://www.autodesk.com/in/support/account/education/students-educators/eligibility)) |
| Kaggle Learn | Free, short, hands-on data and machine learning in the browser | `reported`: under 16 a guardian sets up the account ([MEI guidance](https://mei.org.uk/wp-content/uploads/2025/02/mei-ds-kaggle-guidance.pdf)) |
| Duke: Introductory Human Physiology | University-level physiology for Pre-Medical class 11–12 | Coursera: free to learn, certificate paid; a parent involved under 18 ([Coursera](https://www.coursera.org/learn/physiology)) |
| Johns Hopkins: Psychological First Aid | 6 hours; useful for medicine, nursing, psychology and teaching | It discusses crises; the card says to have an adult to talk to ([Coursera](https://www.coursera.org/learn/psychological-first-aid)) |
| Canva Design School: Graphic Design Basics | Free, 12 short lessons, practical design for arts, media and IT | Canva's age rule not found ([Canva](https://www.canva.com/design-school/courses/graphic-design-basics-from-the-experts/)) |
| Pakistan Science Club STEM camps | Hands-on circuits, machines and robots for ages 11–16 | Islamabad, in summer; fee not published ([PSC](https://paksc.org/?p=12805)) |

**Not added:**

| Course | Why not |
|---|---|
| Google UX Design Certificate | Paid Coursera subscription (about USD 49 a month for 3–6 months) and aimed at job seekers, not school students ([Google](https://grow.google/certificates/ux-design/)) |
| Alison (workplace safety and others) | Paid for by advertising, certificates paid, quality varies; ads near minors go against ADR-0007's aim ([Alison terms](https://alison.com/about/terms-of-use)) |
| Corporate Finance Institute (Excel, accounting) | Which courses are free could not be confirmed; aimed at professionals. Re-check for accounting later |
| University of London: Introduction to English Common Law | Free access not confirmed (see above). Harvard's free "Justice" covers a law preview meanwhile; re-check |
| Hunar Foundation | No official page with courses, fees or age rules found. Ask the foundation; NAVTTC and TEVTA cover the same trades |
| NUST / PIEAS summer camps | No current NUST camp of its own found (past camps were run by LearnOBots at NUST, fees unknown); no PIEAS school camp found. Pakistan Science Club camps added instead |
| "Health Sciences / Lab Tech" (FBISE Matric-Tech, TEVTA) | A stream, not a course: already a path in the app (`matric_tech_health`) |

**New data rule:** `cost: unknown` means the fee is not published. Such a course is never shown as free, never passes the "Free only" filter and is never listed first. NCA summer camp moved from "paid" to "unknown", and Red Crescent first aid from "free" to "unknown" (its cost depends on the branch).

## 4. For later: after Matric, after Inter, or at 18

| Programme | Provider (type) | Cost | Mode | Who | Paths | Source | Level |
|---|---|---|---|---|---|---|---|
| DigiSkills.pk freelancing and digital skills (about 24 courses per batch, e-certificates from VU and Ignite) | Ministry of IT and Telecom, funded by Ignite | Free | Online, in batches | No official age rule found; batches open and close | IT, business, media, graphic design | [digiskills.pk](https://www.digiskills.pk/) | primary |
| Prime Minister's Youth Skills Development Programme / Hunarmand Pakistan (3–6 month trades, AI, e-commerce, technical) | NAVTTC (federal) | Free | Physical and online | Reported 18–30 to 18–45, Matric minimum, varies by programme | DAE, technical and vocational, engineering technology, hospitality, agriculture | [navttc.gov.pk](https://navttc.gov.pk/?p=98) | primary |
| TEVTA short courses (for example AutoCAD, evening classes, both genders) | TEVTA Punjab (provincial) | Free, small allowance reported | Physical | Matric | Technical and vocational, engineering technology | [eduvision.edu.pk](https://www.eduvision.edu.pk/edu_news/tevta-short-course-admission-under-skill-sector-plan-news-2536) | reported |
| PSDF skills training, incl. women's digital tracks | Punjab Skills Development Fund (provincial) | Free, monthly stipend on some courses | Physical and online | 18–35 in general; women's tracks 19–40 | Technical, IT, fashion, hospitality | [psdf.org.pk](https://www.psdf.org.pk/empowering-rural-women) | primary |
| Bano Qabil: 3-month IT courses (web development, graphic design, digital marketing, freelancing) | Alkhidmat Foundation (NGO) | Free | Physical, many cities (Alkhidmat says 65) | Age rule not found: ask the centre | IT, computer science, media, arts and design, business | [alkhidmat.org](https://alkhidmat.org/banoqabil) | primary |
| Saylani Mass IT Training (web, app, AI, e-commerce) | Saylani Welfare Trust (NGO) | Mostly free; entry test | Physical, several cities | Some courses: Matric and own laptop | IT, computer science | [saylanimit.com](https://www.saylanimit.com/) | primary |
| Jamapunji investor education | Securities and Exchange Commission of Pakistan | Not stated | Seminars (mostly universities), web portal | University students | Commerce, business, accounting | [secp.gov.pk](https://www.secp.gov.pk/media-center/event-gallery/secp-and-icmap-sign-mou-to-promote-investor-education-and-awareness/) | primary |

## 5. Can Rahyaab track progress?

| Provider | What exists | What Rahyaab can do |
|---|---|---|
| Khan Academy | Teacher class codes and class reports, free. Public API closed in 2020 ([Khan API GitHub issue](https://github.com/Khan/khan-api/issues/149)) | The **school** runs a Khan class; the teacher confirms completion in the Rahyaab dashboard |
| Code.org | Teacher sections with a progress view | Same: teacher confirmation |
| Cisco NetAcad, IBM SkillsBuild | Digital badges on Credly, verifiable online, but they show the learner's real name | **Do not collect.** A teacher may tick "certificate seen" |
| British Council Teens | No progress tracking | Rahyaab's own English check |
| Physical courses (TEVTA, Red Crescent, NCA, Bano Qabil) | Attendance and certificates at the centre | Teacher or parent confirmation; Rahyaab's own check afterwards; partner codes only with a signed agreement (later) |

**Conclusion:** Rahyaab cannot prove that a student finished an outside course, and should not pretend to. It can:
- record what the student says;
- record what a responsible adult confirms;
- **measure knowledge and practical skill with its own checks** before and after.

That last part is the honest "depth of understanding" signal, and it works for every course type. The design is in RFC-0006.

## 6. Gaps and next research

- **Arts, humanities, law, education and media** have few Pakistani free options for under-18s in this round (NCA, MoMA, British Council). Next: Alhamra and Karachi Arts Council classes, PNCA camps, provincial libraries, debating and Model UN societies.
- **Agriculture and veterinary:** only Khan, PhET and HHMI support it. Next: agricultural universities' outreach, NAVTTC agriculture trades.
- **Armed forces and hospitality** have no "start now" course. That is fine: the path page already covers entry routes.
- **Confirm by email or phone before the pilot:**
  - age rules for Cisco, freeCodeCamp, DigiSkills and Bano Qabil;
  - the NCA camp fee;
  - the LUMS fee;
  - the current Technovation season.
- **Thin for Pre-Medical "later" options:** no free medical-skills course for 18+ yet (for example nursing assistant or lab technician short courses). Search next.
- **Not yet searched:** Crash Course (YouTube), Microsoft Learn (age rules vary by country), Google certificates, Duolingo, Scratch, OpenLearn, Saylor Academy, Alison, Akhuwat and TCF programmes, Rescue 1122 training. Add them only after the same checks.
