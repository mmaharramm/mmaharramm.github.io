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
then monitor for new assets. It is program-agnostic, and the [disclosures](/#disclosures) on
this site came out of it. The tooling for every stage is [further down the page](#toolkit).

## Set up once
{: #setup }

None of what follows works from a machine that has not been prepared, and preparing it
mid-engagement wastes the hours when a fresh asset is still soft. Build the box once, then
reuse it on every program.

**The toolchain.** The full inventory is in the [toolkit](#toolkit). The core of it:

```bash
# enumerate, resolve, probe, scan, permute, notify
PD=github.com/projectdiscovery
go install -v $PD/subfinder/v2/cmd/subfinder@latest
go install -v $PD/httpx/cmd/httpx@latest
go install -v $PD/dnsx/cmd/dnsx@latest
go install -v $PD/naabu/v2/cmd/naabu@latest
go install -v $PD/asnmap/cmd/asnmap@latest
go install -v $PD/alterx/cmd/alterx@latest
go install -v $PD/notify/cmd/notify@latest

go install github.com/d3mondev/puredns/v2@latest   # needs massdns
go install github.com/tomnomnom/anew@latest
go install github.com/sensepost/gowitness@latest
```

On macOS, check `which -a httpx` before the first run. Python ships a library with the same
command name and it will shadow the one you want.

**Keys, which matter more than the tools do.** Same apex, same binary, four key states:

| Run | Subdomains returned |
|---|---|
| no keys | 861 |
| no keys, all sources | 927 |
| keys | 1637 |
| keys, all sources | 1958 |

More than double, from configuration alone. Get them in this order: Chaos, then several
GitHub tokens rather than one, then Shodan, then whatever free tiers you are willing to
register for. They live in `~/.config/subfinder/provider-config.yaml`, which should never
be in a repository.

**Resolvers and wordlists, refreshed before every large run.** Stale resolvers return
answers that are not there, and those false positives survive all the way into the live
list where they waste a morning.

```bash
curl -s -o resolvers.txt https://raw.githubusercontent.com/trickest/resolvers/main/resolvers.txt
curl -s -o trusted.txt   https://raw.githubusercontent.com/trickest/resolvers/main/resolvers-trusted.txt
curl -s -o best-dns.txt  https://wordlists-cdn.assetnote.io/data/manual/best-dns-wordlist.txt
```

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

**Which program, before any of that.** The choice decides more than the testing does.

- A wildcard apex in scope beats a list of named hosts, because it licenses the whole of
  Phase 2 instead of a handful of checks.
- Prefer programs that add scope often, have few known issues listed, and have not paid out
  much recently. All three say the same thing: less picked-over.
- A recent acquisition is the softest surface an established program has. The parent's
  security review has usually not reached it yet.
- Self-hosted programs outside the big platforms get a fraction of the traffic. Search for
  the boilerplate text that security.txt and disclosure pages share.
- Read the program's disclosed reports first. They tell you what the triage team accepts,
  what they have already seen, and what they argue about.

**Set a timebox before you start.** Roughly five hours with nothing found is the signal to
change target rather than to try harder, and half an hour is the minimum before judging a
new one. Measure yourself on whether you followed the plan, not on whether the plan produced
a bug that day.

## Phase 2. Discovery, wide and passive first
{: #phase-2 }

The goal here is coverage, not depth. Passive means zero traffic to the target and is always
safe. Active means the target sees you, so it waits until the rules file says automation is
allowed.

A subdomain roughly doubles your chances. An in-scope apex roughly quadruples them, because
it is a whole new tree. So apexes come first, and every apex found here goes back to the top
of this list and is worked again.

### Finding apexes

| Technique | What it gives you | Traffic |
|---|---|---|
| ASN and BGP lookup on the org name | Owned IP ranges, which means owned servers | passive |
| Microsoft tenant domains | Sibling brands sharing one tenant | passive |
| Certificate scan of the owned ranges | Domains named in certs on their own IPs, including expired and self-signed ones no log holds | active |
| Cloud SNI datasets | Their servers hiding inside AWS, GCP and Azure ranges | passive |
| Certificate transparency stream | A ping the moment a new name gets a cert | passive |
| Acquisitions and subsidiaries | New apexes plus the forgotten infrastructure that came with them | passive |
| Reverse WHOIS on the registrant and the company field | Other domains with the same owner | passive |
| Reverse DNS over the owned ranges | Internal naming leaked through PTR records | passive |
| Reverse nameserver | Other domains on a nameserver they run themselves | passive |
| Reverse IP and redirect data | Domains co-hosted with them, and domains redirecting to them | passive |
| DMARC report address | The unique mailbox ID, not the vendor domain, pivots to siblings | passive |
| Analytics and tracker IDs | The same measurement ID across unrelated-looking sites | passive |
| Copyright string, CSP and page metadata | Sites built by the same team | passive |
| Spidering from the main site | Linked hosts that no dataset lists | active |

Everything in that table produces leads, not scope. Each one goes through the scope gate
before it is written to the apex list, and anything unresolved gets dated and left in a
separate file rather than quietly promoted.

**A wildcard certificate makes transparency logs blind.** One apex I worked published a
single wildcard, so not one of the hosts that mattered appeared in any log. All of them came
from DNS brute force instead. Check for the wildcard first, because it decides whether brute
force is an optional extra or the only way you will see the estate at all.

**Classify by who controls the host, not by whether it answers.** Resolving is not the same
as in scope and not the same as theirs. Read the CNAME and the fingerprint on every live
host and put each one in a column:

| Control | Example shape | What it means |
|---|---|---|
| Theirs | Their own load balancer or origin behind a CDN | Test it, this is the engagement |
| A vendor's, on their domain | CNAME into a SaaS provider | Out. They cannot authorize you to test somebody else's product |
| Parked or dangling | Default provider placeholder, or a CNAME with nothing behind it | Takeover candidate, and a finding in itself |
| Dead | No address record | Not now. Worth monitoring, because dead names come back |

On that engagement most of the hosts that resolved were a vendor's rather than the
program's, and the whole real surface was four hosts. Finding that out took an afternoon and
saved testing things nobody could have paid for.

**Read the scope for the rules that invert your instincts.** Two of them are common enough
to check every time. Non-production can be explicitly out, which reverses the usual
preference for staging. And configuration findings can be excluded unless they cause data
leakage, which changes what is worth writing up rather than what is worth looking at.

### Finding subdomains

Run every passive source and merge, because each one contributes a few percent nobody else
has. Then code search, which finds names that exist only in a repository. Then, if the rules
allow active work, brute force with a resolution wordlist and permute the results, since
administrators name things in patterns and `dev1` implies `dev-1`.

Check for a wildcard before brute forcing. A domain that answers for a name that cannot
exist will return a full wordlist of hosts that do not.

Two checks belong here rather than later, because both are cheap and both are findings on
their own. Dangling CNAMEs, where the DNS record outlives the service it points at. And
virtual hosts, where a dev or staging site answers on an IP you already have but has no DNS
of its own, which you find by replaying your name list as `Host` headers against non-CDN
addresses.

Then one pass to find what is alive, capturing status, title, technology, server and IP.
That file is what the rest of the engagement runs on, so it is worth the extra flags.

No testing in this phase, only a list.

## The client is the contract
{: #client-contract }

This is where most of the surface worth testing came from on the last engagement I ran, and
it is the part a crawler cannot do for you. An API host that answers 404 at its root has no
discoverable routes. The application that talks to it has all of them, and you can have them
offline, without sending the target a single request.

**Recover the route table from the bundle, do not guess paths.** The useful part is that
front ends almost never write a route out as a literal. They concatenate a base constant
with a leaf, so a grep for strings beginning with a slash returns fragments: you will see
the base and you will see the leaf, and you will never see the route they form. Resolve the
base constants first, then bind every concatenation site to the nearest preceding one. The
output is a route list with no unresolved leaves, which is a thing you can test; a bag of
fragments is not.

**Take the verb from the call site.** A path tells you nothing about the method. Probe a
route with the wrong verb and the response says "no handler", which reads exactly like "no
route" and quietly retires live surface. Twice on that engagement a route was written off
this way and both were gated endpoints the console reached with a different method.

**Fetch every chunk, not just the entry bundle.** Lazy chunks are named in the asset
manifest and most of them had never been downloaded, because comparing content hashes from
the manifest proves the chunks are unchanged while never opening them. Unchanged is not the
same as mined. Several routes existed in no other file, including an entire API version.

**Decompile the mobile client too.** It gives you wire field names, the request and response
shapes, and in the best case the application's own role and permission model. That model is
a written statement of what the server is supposed to enforce. Measuring the gap between it
and what the server actually enforces is the whole authorization game, and it turns
authorization testing from guesswork into a checklist.

**Keep the extraction as a baseline you can diff.** On the next round, re-run it against the
new bundle and set-diff the route list rather than re-deriving it by hand. A route that
appears between two builds is new functionality, tested by nobody.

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

**Open immediately, whatever tier the rest of the ranking gives them.** Jenkins, GitLab,
Grafana, a Tomcat manager, SonarQube, Airflow, Kibana, and anything else that is an admin
console by design. These are either locked down or they are the whole engagement, and it
takes one request to find out which.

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

### Calibrate the oracle before you retire anything

Most of the cost of a long engagement is not missed bugs, it is surface written off on a
response that was misread. Three calibrations are worth establishing on day one and
re-establishing every round, because a deploy can change all of them.

**The absence oracle is a pair, not a status.** It is the status plus which component
produced it. On the estate I was working, a short 404 with no server header was the
application saying there is no handler at that path on that verb. A slightly different
response carrying the load balancer's own header meant no listener rule matched, which says
nothing whatever about whether the leaf exists. They look alike in a terminal and they mean
opposite things.

**Distinguish the role check firing from the role check being skipped.** A uniform
permission-denied envelope means authorization ran and refused you. Reaching the handler's
own input validator, a complaint about a missing field or a malformed identifier, means
authorization did not run at all and you are already inside. The second response is a
finding wearing the costume of an error.

**Prove that authentication runs where authorization does not.** The obvious objection to
the paragraph above is that the validator might sit in front of authentication, in which
case it says nothing. Close it with a no-credential pole: send the same request with no
authorization header. If that returns unauthorized and the low-privilege token returns the
validator error, authentication runs on the route and authorization does not. One extra
request per leaf, and it is the difference between a finding and an argument.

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

## Reflexes
{: #reflexes }

Things worth trying on every target, collected because each one has paid at least once.

**Surface**

- Versioned endpoint? Try the older version, and try removing the version entirely. Old
  routes outlive the authorization rewrite that replaced them.
- Pull endpoints from the JS bundles and from the mobile app, not only from the crawler.
  When a bundle changes, something shipped.
- Content type beats status code. A single-page app returns 200 for everything, so a 200
  with a JSON body is a route and a 200 with the app shell is not.
- A permissive `Access-Control-Allow-Origin`, especially one reflected from the request, is
  worth a read attempt before you move on.

**Authorization**

- Go to user management first on anything multi-tenant. Invites leak names, invites remove
  people from organisations they own, and the second object in a two-step flow is rarely
  checked as hard as the first.
- UUIDs do not kill IDOR. They raise attack complexity. Find the endpoint that hands the
  identifiers out and the complexity is gone.
- Register every role, then try each role's object with every other role's token. The bug
  lives in the gap between two roles, not inside either one.

**Discipline**

- If the documentation says you cannot do something and you can, that is a bug, and it is
  already half-written for you.
- The same flaw on a different endpoint is a separate report on some programs and one
  consolidated report on others. The deciding question is whether they pay per issue or per
  occurrence, and their own triage replies answer it. Guessing wrong in the generous
  direction costs you nothing; guessing wrong in the other direction fills your queue with
  duplicate closures.
- Low-severity findings are still findings. They also build the relationship that gets your
  critical read carefully.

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
- **Run a positive control at both ends of every batch.** One request that you know returns
  the permission-denied envelope, before the batch and after it. Without it a run of
  interesting responses could just as easily mean your token expired halfway through, and
  you will not be able to tell which from the log afterwards.
- **Fabricate every identifier and send empty bodies on writes.** An object identifier you
  invented comes back "does not exist", which proves the authorization question without
  touching a real record. A write probed with an empty object gets refused by the validator,
  which is the answer you wanted anyway.
- **Never probe a destructive route, and record it as excluded rather than unknown.** A
  delete endpoint left blank in a route table reads as untested next round and somebody
  tests it. Write the reason in the row.
- **A 200 is not proof of a broken object reference.** If the response contains your own
  data because the server ignored the identifier in the path, that is a correctly behaving
  endpoint and a false positive. Diff the body against what the victim account sees. The
  finding is the victim's distinct object coming back to you, never the status code.
- **Order mutating tests so the control does not destroy the thing the attack needs.** A
  harness that deletes the victim's object as its control and then has the attacker try the
  same identifier will report "protected" on an endpoint that is wide open.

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

Four things that change how fast a report moves:

- **Write the reproduction as `curl`, not as Burp steps.** An engineer can paste it into a
  terminal. Nobody wants to rebuild your proxy history to confirm a finding.
- **Score it yourself and show the vector.** A pre-written severity with the reasoning
  attached gets argued with on the reasoning. A number with nothing behind it gets
  downgraded by default.
- **Write the fix for their framework.** "Validate the input" is not a fix. The decorator,
  the middleware, the policy object that their stack already provides is a fix, and it is
  the difference between a report that closes in a week and one that sits open.
- **Write for two readers.** The security person needs the impact, the developer needs the
  line. Both are reading the same report.

If you can add a detection rule for it, add one. A finding that also tells them how to see
it happening again is worth more than the bounty attached to it.

## The vendor-position filter
{: #vendor-filter }

After the first batch comes back, you are no longer guessing what this program pays for.
They have told you, in their own words, in the triage reply. Write those words down and run
every later draft past them before it goes out. It is the cheapest rejection you will ever
avoid, because it costs nothing and it happens before you have spent a day on the write-up.

Mine the reply for six things:

- **Root cause already paid.** Many programs state that they pay once per issue, and they
  decide what counts as one issue. If they merged two of your findings because the
  underlying cause was the same, every further instance of that cause is, by their own
  logic, the same issue. Consolidate the family into one report or do not send it. Sending
  them one at a time produces a row of duplicate closures and reads as padding.
- **Components they have already condemned.** If they tell you an endpoint family is being
  deleted in a migration, a finding there is discounted the moment it arrives. It is not
  worthless, but the pitch is "your fix does not cover these mounts", never "here is a new
  vulnerability".
- **Their boundary test.** Watch for a sentence like "that user could already reach their
  own data by other means". That is them telling you self-access is not impact on this
  program. A finding has to cross a user, privilege or payment boundary.
- **Their impact ceiling, and the half of it that helps you.** When they argue a
  confidentiality finding down to nothing by naming what their product actually does, they
  have also just told you which action is worth money. Price the next finding in that
  currency and quote their own sentence back as the argument.
- **Accepted risks.** Token lifetime, revocation, a documented business decision. Once they
  have accepted one, no severity argument may lean on it, and re-raising it costs
  credibility on the report it was attached to.
- **Named policy exclusions.** Read them again after the first reply rather than before.
  Half of them only mean something once you have seen how the team applies them.

Three habits around the filter, each learned by getting one of them wrong:

- **Pre-stage the rebuttal with the report.** Write the response to the objection you expect
  while the evidence is still in front of you. When it arrives three weeks later you will be
  working on something else.
- **Never edit a sent report.** They hold that exact text. A later message quoting your
  edited copy is quoting something they never received.
- **Correct a factual error once, then drop it.** If they justify a decision with a
  technical claim that is wrong, say so plainly, decline to ask for a re-score in the same
  breath, and let it go if they hold. And never argue a point your own evidence already
  refutes, however much you want the finding to be bigger.

## Phase 7. Monitor
{: #phase-7 }

Being first to a new asset is where the edge compounds on a program everybody has already
farmed. Re-run certificate transparency and alive checks on a schedule. When a new subdomain
or a fresh deployment appears, test it inside its misconfiguration window, before it gets
hardened.

Watch for change, not only for new names. Diff status code, content length, title and body
hash per host, and look at anything that moved:

- A host that was an empty page and is now an application.
- A different service on an address you already had, which usually means a migration, and
  migrations ship without the auth layer more often than first deployments do.
- Source control exposed at `/.git`, which appears during deploys and disappears after them.
- A CNAME that stopped resolving to anything, which is a takeover until proven otherwise.
- A certificate issued hours ago. Re-check those names at six, twenty-four and forty-eight
  hours, because the certificate usually lands before the site does.

Never delete a host for being dead. Dead hosts are the ones worth diffing.

None of this runs without the automation clause in the rules file. Hourly jobs against a
program that forbids automated scanning is the fastest way to lose an account.

## Per-program checklist
{: #checklist }

One copy per program, every blank filled in.

```markdown
# <program> - engagement checklist
Platform / URL:        ____
Bounty or VDP:         ____      Safe harbour: ____
Wildcard in scope:     ____      Automation allowed: ____
Disclosed reports read: ____     Timebox before switching: ____
Status:  [ ] recon  [ ] triage  [ ] testing  [ ] reporting

## Box ready (once, not per program)
- [ ] Tools on PATH, `which -a httpx` is the Go one
- [ ] Keys loaded: chaos [ ] github xN [ ] shodan [ ] other ____
- [ ] Resolvers + wordlists refreshed today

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
Apex sources - tick what ran, record what only it found:

| Source              | Ran | New apexes | Note |
|---------------------|-----|------------|------|
| ASN / BGP           |     |            |      |
| MS tenant           |     |            |      |
| Cert scan of ranges |     |            |      |
| Cloud SNI datasets  |     |            |      |
| CT stream           |     |            |      |
| Acquisitions        |     |            |      |
| Reverse WHOIS       |     |            |      |
| Reverse DNS / NS    |     |            |      |
| Reverse IP          |     |            |      |
| DMARC ID            |     |            |      |
| Tracker IDs         |     |            |      |
| Copyright / CSP     |     |            |      |
| Spidering           |     |            |      |

- [ ] Every apex above re-entered this phase
- [ ] Passive subdomain sources merged (each one's unique contribution visible)
- [ ] Wildcard cert on the apex? ____  (if yes, CT is blind and brute force is mandatory)
- [ ] Every live host classified by control: theirs / a vendor's / parked / dead
- [ ] Scope re-read for inverted rules (non-prod out? config-only excluded?)
- [ ] Brute force + permutations (only if automation allowed)
- [ ] Dangling CNAMEs checked
- [ ] VHOSTs tried on non-CDN IPs, hits confirmed with --resolve
- [ ] Historical URLs and parameters
- [ ] Alive check: status, title, tech, server, IP
- [ ] Apexes: ____  Discovered: ____   Alive: ____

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
- [ ] Identifiers seen (IDOR fuel): ____
- [ ] Auth model and every role registered: ____

Client as contract:
- [ ] Every chunk in the asset manifest fetched, not just the entry bundle
- [ ] Base constants resolved, routes assembled (unresolved leaves: ____)
- [ ] Verb taken from the call site for every route
- [ ] Mobile client decompiled: wire fields [ ]  role / permission model [ ]
- [ ] Route table saved as a diffable baseline: ____

Oracles calibrated this round:
- [ ] App "no handler" vs edge "no listener" distinguished: ____
- [ ] Permission-denied envelope vs handler validator: ____
- [ ] No-credential pole added to every leaf claimed

## 5. Test by priority  (hit / miss / n/a)
- [ ] Broken access control and IDOR   -> ____
- [ ] Auth and gate bypass             -> ____
- [ ] Business logic                   -> ____
- [ ] Injection (confirm only)         -> ____
- [ ] Misconfiguration on fresh assets -> ____

## Guardrails
- [ ] Working PoC captured for every finding
- [ ] Positive control at head AND tail of every batch: ____ / ____
- [ ] Identifiers fabricated, write probes sent with empty bodies
- [ ] Destructive routes recorded as excluded, with the reason, never probed
- [ ] Every 200 diffed against the victim control, not accepted on status
- [ ] Confirmed then stopped, no exfil / persistence / pivot
- [ ] Light touch and manual, no mass scanning
- [ ] Hit real data -> stopped and reported

## 6. Reporting (per finding)
- [ ] Title: ____          Severity + vector: ____
- [ ] Repro as curl, runs as written [ ]   Controls included [ ]
- [ ] Impact for security reader [ ]   Fix for their framework [ ]
- [ ] Proven / inferred / not executed, written out
- [ ] Detection rule attached (optional): ____
- [ ] Rebuttal pre-staged for the objection you expect: ____
- [ ] Submitted: ____   Status: [ ] triage [ ] paid [ ] accepted-risk [ ] declined [ ] dup [ ] withdrawn

## Vendor-position filter  (fill in after the FIRST triage reply, then gate every later draft)
- [ ] Pays per issue or per occurrence?            ____
- [ ] Root causes already paid (do not re-send):   ____
- [ ] Components they said they are deleting:      ____
- [ ] Their boundary test (is self-access impact?): ____
- [ ] Their impact ceiling, and what they conceded matters: ____
- [ ] Accepted risks, never to be leaned on again:  ____
- [ ] Policy exclusions, re-read after the reply:   ____
- [ ] Sent reports are frozen: no edits to any text they already hold

## 7. Monitor  (only if automation allowed)
- [ ] Re-run schedule: ____          Notification tested: ____
- [ ] Diffing status / length / title / body hash, not just new names
- [ ] New or changed since last run: ____
- [ ] Fresh certs re-checked at 6 / 24 / 48 h
- [ ] Next check: ____
```

## Where this came from
{: #origin }

Every part of this is here because something went wrong without it. The triage phase, after
two days spent on hosts that could never have held anything. The guardrails, after a control
request matched more than it was meant to. The reporting section is shaped by which reports
got reproduced the same day and which came back with questions.
