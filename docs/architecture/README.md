# Architecture

| Item | What |
|---|---|
| [`SYSTEM_DESIGN.md`](SYSTEM_DESIGN.md) | The high-level design: goals and quality targets, C4 levels 1–4, deployment, UML structural and behavioural views, DFDs, the data model and cross-cutting concerns |
| [`../university/fyp1-diagrams/`](../university/fyp1-diagrams/) | The FYP-I report diagrams (draw.io + SVG): module, activity, use case, three system sequence diagrams and the crow's-foot ERD. Seven more from January 2027 (architecture, enrolment, game lifecycle, consent, result sharing, ERD, cache) are explained in its README. The earlier PlantUML set (35 diagrams) was archived on 22 Dec 2026 in `archive/diagrams-plantuml/` |
| [`database/schema.sql`](../../database/schema.sql) | Reviewed PostgreSQL 16 DDL (the FYP-I ERD shows the 22 report tables of it) |
| [`adr/`](adr/README.md) | 16 architecture decision records |
| [`rfc/`](rfc/README.md) | 4 RFCs, plus the RFC process and template |

**Related:**
- `docs/api/` (OpenAPI);
- `docs/devops/` (CI/CD);
- `docs/security/` (threat model, compliance, data governance);
- `docs/testing/` (strategy and cases).

The `archive/system-design-drawio/` folder (moved from `System Design/` on 9 Nov 2026) holds the earlier draw.io drawings for the superseded Big Five design. It is kept unchanged, for history only.

