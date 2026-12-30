---
title: "Bug Bounty Methodology"
permalink: /bug-bounty/
layout: bugbounty
excerpt: "How an engagement runs from the first read of the scope to the last report: cutting thousands of discovered hosts down to the few worth testing, working those by bug class, and proving a finding without leaving safe harbour. Eight phases, a checklist to copy per program, and the tooling for every stage."
sitemap: true
---

## The funnel
{: #start }

Bug bounty work is a filtering problem before it is a hacking problem. Recon hands back
thousands of hosts and almost none of them can hold anything worth reporting. What follows
is how that list gets cut down, what gets tested on whatever survives, and what a finding
has to carry before it is submitted.

> **Recon is a funnel, not a collection.** Tools hand you the noisy top, thousands of hosts.
> Judgement produces the narrow bottom, the ten or twenty that matter. The skill is throwing
> things away, not gathering them.

In one line: understand the business, lock the scope, cast a wide passive net, triage to a
ranked short list, go deep on a few, test authorization and logic first, prove it and stop,
then monitor for new assets. It is program-agnostic. The tooling for every stage is
[further down the page](#toolkit).

## Phase 0. Understand the business
{: #phase-0 }

Twenty to thirty minutes, no tools. Three questions:

- What does this organisation actually do?
- Where does the value sit: money, sensitive data, trust, or intellectual property?
- What would genuinely hurt them if it broke?

That last answer is what triagers pay for, and it frames every later decision about which
host is worth the time. Then name the asset types that hold the value: identity and auth,
payments, user data, admin surfaces, APIs.

## Phase 1. Lock scope and rules
{: #phase-1 }

Read the brief twice. Produce three files before anything else: `scope-in`, `scope-out`,
`rules`.

Into `rules` go the things that get people banned rather than paid: banned test types such as
denial of service, automated scanning or social engineering, proof-of-concept requirements,
staging versus production guidance, and disclosure terms.

**The grey-zone rule.** A subdomain of an in-scope apex can still be out of scope when it is
contractor-operated or sits on a different registered domain. Verify against the live scope
table before sending a single packet. It is the most common way to end up outside safe
harbour.

## Phase 2. Discovery, wide and passive first
{: #phase-2 }

The goal here is coverage, not depth, and passive means zero traffic to the target.

Certificate transparency logs, sorted by certificate date so new names surface first. Passive
subdomain enumeration. Public DNS datasets. Historical URLs and parameters from archive
sources. Code search for references to hosts in the organisation's own repositories and its
employees' repositories.

Then one pass to find what is alive, capturing status, title, technology and server.

No testing in this phase, only a list. Every new in-scope apex found here goes back to the
top of this phase, because an apex is worth far more than a subdomain.

## Phase 3. Triage
{: #phase-3 }

Turning thousands of live hosts into roughly twenty worth opening.

**Kill immediately.** Workstations, laptops, printers, VPN and dial-up endpoints, IP-named
hosts, mail nodes, and anything dead. On one engagement that was around ninety percent of the
hosts that had come back alive.

**Bucket the survivors:**

| Bucket | Why it matters |
|---|---|
| `200` real applications: login, dashboard, data, API | The primary hunting ground |
| `401` and `403` gates | The gate itself is the target, bypassing it is the finding |
| `30x` redirects | Follow, then re-bucket. Often hides the real application |
| dev, staging, uat, sit, anything marked new or review | Less tested, open misconfiguration window |
| APIs: `api.` hosts, `/api` paths, swagger, graphql | Authorization, IDOR and logic ground |

**Give every survivor a one-line "what is this".** Anything that cannot be described gets
fingerprinted until it can: headers, view source, JS bundles, `robots.txt`.

**Rank by expected value.** An application with authentication, roles and data beats
brochureware. Staging and fresh deployments beat production, because they are less
picked-over. Database-backed and API-driven beats read-only. A host with a certificate issued
last week beats one that has been public for five years and farmed by everybody.

The output is a ranked dossier: Tier 1 go now, Tier 2 gated so the bypass is the target,
Tier 3 probe later, and Skip with a written reason.

## Phase 4. Deep dive on three to five targets
{: #phase-4 }

One well-mapped application beats a hundred shallow-scanned hosts.

Per target: fingerprint the stack, then map the full input surface. Query parameters, forms,
path identifiers, and every API endpoint the front-end actually calls, which means reading
the JS bundles rather than guessing. Note the authentication model and every identifier that
appears, because identifiers are future IDOR fuel.

Two things before any testing starts. Use the application as a normal user, so you know what
normal looks like before you break it. And register every role the product offers: the
interesting bugs live in the gap between what two roles can do.

## Phase 5. Test by bug class, in priority order
{: #phase-5 }

On a mature program the easy classes are picked clean. What still gets accepted, in the
order it is worth working through:

1. **Broken access control and IDOR.** Swap identifiers, reach endpoints unauthenticated, try
   one role's object with another role's token.
2. **Authentication and gate bypass.** Path normalisation, verb change, header trust, reaching
   the object the gate protects by a route the gate does not cover.
3. **Business logic.** Mass assignment, parameter pollution, client-side-only checks, process
   steps that can be skipped or replayed.
4. **Injection.** One parameter, one benign probe. Confirm only.
5. **Misconfiguration on fresh assets.** Exposed admin interfaces, directory listings serving
   secrets, debug endpoints left on.

Worth trying on every target: if an endpoint is versioned, try the older version and try
removing the version entirely. If the documentation says you cannot do something and you can,
that is a bug. If the application uses UUIDs, IDOR is still worth hunting, you just need the
endpoint that hands out UUIDs.

## The tinkering loop
{: #loop }

Inside every test, the same five steps:

- **Observe.** What does this request do normally? Read the response like it is telling you
  something.
- **Hypothesise.** "If the developer did X, then changing Y should cause Z." Say it before
  touching anything.
- **Manipulate.** Change one thing. One parameter, one field, one method. Change two and you
  will not be able to explain the result afterwards.
- **Read.** Diff the response. Status, length, timing, error text. The divergence is the clue.
- **Adjust.** Wrong? Change the hypothesis, not the discipline.

## Guardrails
{: #guardrails }

What keeps an engagement inside safe harbour.

- **Every finding needs a working proof of concept.** No scanner output. No version banners
  or known-library reports without demonstrated impact.
- **Confirm, then stop.** One request that proves it. No exfiltration, no persistence, no
  pivoting.
- **Hit real personal data and stop immediately,** then report it. Do not browse it, do not
  keep it, and say in the report exactly what happened.
- **Stay light-touch and manual.** Mass scanning ephemeral hosts reads as an attack and gets
  programs annoyed, even when it is permitted.
- **Prove it against something you own.** Pick a target that cannot exist, or bound the
  payload so it can only match your own record. A control designed to match nothing and a
  payload that matches everything often differ by one character.

## Phase 6. Report
{: #phase-6 }

What every report carries:

- **Reproduction steps that run as written**, with the controls included, not just the
  winning request. A control that proves the gate was live for the same token, in the same
  session, is what turns "it returned 200" into evidence.
- **The negative results too.** The probe that could not match, the fabricated identifier, the
  sibling endpoint that behaved correctly. These are what rule out the innocent explanations,
  and they are the difference between a report that gets acted on and one that gets rebuilt
  from scratch before anybody believes it.
- **An explicit confidence ordering.** What is proven, what is inferred, and what was not
  executed and why. Naming the limits of your own evidence costs nothing and means a
  correction from their engineers is ordinary triage rather than a credibility problem.
- **Honest impact.** The business consequence in their terms, and a severity computed rather
  than recited.
- **Remediation a developer can apply**, including the ordering if the order matters.
- **Chained enablers filed as part of the chain**, not as separate findings. A low-severity
  information leak that turns one account takeover into all of them belongs in the critical,
  scored at near zero on its own.

## Phase 7. Monitor
{: #phase-7 }

Being first to a new asset is where the edge compounds on a program everybody has already
farmed. Re-run certificate transparency and alive checks on a schedule. When a new subdomain
or a fresh deployment appears, test it inside its misconfiguration window, before it gets
hardened.

## Per-program checklist
{: #checklist }

One copy per program, every blank filled in.

```markdown
# <program> - engagement checklist
Platform / URL:        ____
Bounty or VDP:         ____      Safe harbour: ____
Status:  [ ] recon  [ ] triage  [ ] testing  [ ] reporting

## 0. Business
- [ ] What does the org do?                      ____
- [ ] Where is the value (money/data/trust/IP)?  ____
- [ ] What would genuinely hurt them?            ____
- [ ] Which asset types hold it?                 ____

## 1. Scope and rules
- [ ] Brief read twice
- [ ] In scope:            ____
- [ ] Out of scope + why:  ____
- [ ] Grey zone to verify: ____
- [ ] Banned test types:   ____
- [ ] PoC / disclosure requirements: ____
- [ ] Files written: scope-in [ ]  scope-out [ ]  rules [ ]

## 2. Discovery (passive first, no testing)
- [ ] CT logs, sorted by cert date
- [ ] Passive subdomain enumeration
- [ ] Historical URLs and parameters
- [ ] Alive check: status, title, tech, server
- [ ] Discovered: ____   Alive: ____

## 3. Triage
- [ ] Noise removed: ____ hosts  ->  survivors: ____ hosts

| Host | Status | What is it | Tier | Bug classes to hunt |
|------|--------|-----------|------|---------------------|
| ____ | ____   | ____      | 1    | ____                |
| ____ | ____   | ____      | 2    | bypass              |
| ____ | ____   | ____      | Skip | reason: ____        |

## 4. Deep dive (repeat per target, pick 3-5)
Target: ____
- [ ] Fingerprint: server ____  powered-by ____  cookies ____  CSP ____  framework ____
- [ ] robots.txt [ ]   sitemap.xml [ ]   JS bundles read [ ]
- [ ] Query params:    ____
- [ ] Forms:           ____
- [ ] API endpoints from JS: ____
- [ ] Identifiers seen (IDOR fuel): ____
- [ ] Auth model and every role registered: ____

## 5. Test by priority  (hit / miss / n/a)
- [ ] Broken access control and IDOR   -> ____
- [ ] Auth and gate bypass             -> ____
- [ ] Business logic                   -> ____
- [ ] Injection (confirm only)         -> ____
- [ ] Misconfiguration on fresh assets -> ____

## Guardrails
- [ ] Working PoC captured for every finding
- [ ] Confirmed then stopped, no exfil / persistence / pivot
- [ ] Light touch and manual, no mass scanning
- [ ] Hit real data -> stopped and reported

## 6. Reporting (per finding)
- [ ] Title: ____          Severity computed: ____
- [ ] Repro steps with controls [ ]   PoC [ ]   Impact [ ]   Remediation [ ]
- [ ] Proven / inferred / not executed, written out
- [ ] Submitted: ____   Status: [ ] triage [ ] accepted [ ] dup [ ] N/A

## 7. Monitor
- [ ] Re-run schedule: ____
- [ ] New assets since last run: ____
- [ ] Next check: ____
```

## Where this came from
{: #origin }

Every part of this is here because something went wrong without it. The triage phase, after
two days spent on hosts that could never have held anything. The guardrails, after a control
request matched more than it was meant to. The reporting section is shaped by which reports
got reproduced the same day and which came back with questions.
