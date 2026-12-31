---
title: "Session Token and Service API Key in a World-Readable Object"
date: 2026-12-25 06:04:00 +0100
categories: [disclosures]
tags: [bug-bounty, mobile, aws, s3, credential-exposure, responsible-disclosure]
permalink: /session-token-in-world-readable-object/
icon: fa-box-open
excerpt: "The in-app help feature attaches a log bundle. The bundle held a live session token and a shared service API key, and the upload was presigned public-read into a production bucket."
published: true
---

When a user sends a message through the in-app help feature, the app attaches a gzipped bundle
of its own internal log. The server returns a presigned upload form for that bundle, and the
form sets the object public-read. So it lands in a production bucket as a world-readable
object.

The log inside it contained the user's live session token.

## End to end, against my own account

1. In the app: help, send a message, submit.
2. The app's own log records the presign it received and the upload result, which is how the
   object key and bucket became known to me in the first place.
3. From a machine with no credentials, no configuration and no headers, a plain GET on that
   object returned 200 and about 29 KB of gzip.
4. Unpacked, that is roughly 280 KB and 2,700 lines of application log.
5. I extracted the session token from the anonymously downloaded file and replayed it against
   the API. Profile returned 200. The saved payment card list returned 200.
6. A state-changing call with the same token, to establish this was not read-only access: an
   endpoint that mints a support credential in the account's name returned 200. It changes state
   without altering or deleting account data.

The bundle contains both the access token and the refresh token, because one log statement
records the whole login response body. The refresh endpoint is unauthenticated by design and
takes only the token value, and refresh tokens are not rotated on use or on re-issue. The
refresh token alone is therefore enough to mint a fresh session, and the exposure is not bounded
by the 60-day access token lifetime.

The bundle inspected was my own. That every user's upload carries the same credentials follows
from the logging statement, which is not user-conditional; it was not established by reading
another user's bundle, which the rules of engagement forbid and I did not do.

## What else was in the file

Two items I asked them to treat separately from the session token.

**A service API key**, appearing 47 times in that one file. It is a service-level key, identical
for every user rather than per account, which means it has been published in every bundle any
user has ever submitted. Rotating it is a different piece of work from fixing the object
permissions, and I raised it as its own exposure.

**An access token from the other identity provider**, plus card metadata, the account email
address and the user id. The card metadata (last four digits, brand, card id) appeared six times
each; the email address appeared 84 times and the user id 89. The other provider's token had
already expired when I checked it, so I made no claim about single sign-on. The file also held
47 logged HTTP request lines and 30 API response bodies.

## Where the bug actually lives

This is the part that determines where the fix belongs.

Their first read was that guessing the object key is unlikely, so the risk is low. Guessing
really is a poor route, and I measured the search cost. The key is the user id plus a
millisecond timestamp from the server clock at presign time, so for a known user the residual
entropy is the millisecond within the minute of submission, roughly 60,000 candidates. Two
hundred anonymous requests at 40 threads took 2.95 seconds with no throttling responses, which
extrapolates to about fifteen minutes for the whole window from a single machine. The oracle
is clean too: an existing key returns 200 and a missing one returns 403, because listing is
denied.

But key prediction is an aggravating factor, not the vulnerability. The defect is that a live
credential is written into a world-readable object at all. Once that is true, anyone who
obtains the key by any route owns the account, and guessing is the hardest of those routes.
Routes that need no guessing at all:

- support tooling and third-party helpdesk integrations, where the key appears in a ticket, an
  agent's console or an export
- proxy, CDN, gateway or WAF access logs, theirs or an intermediary's
- screenshots and screen shares during a support interaction
- any future change that grants listing on the bucket

That last one is the prioritisation argument. Listing is correctly denied today, which is what
keeps this from being a bulk issue. But the objects are already public, so a single policy
change converts a per-victim issue into a retroactive bulk one covering every bundle ever
uploaded. The exposure has already happened, and it stays until the objects are made private.

## The timestamp barrier was not real

The first report assumed the attacker had to know the minute of the victim's submission, then
try roughly 60,000 millisecond values inside it. A follow-up removed that assumption.

The same `POST /api/feedback` body carries a `feedbackId` field. It reaches the MongoDB query as
an object rather than a string, so an operator substitutes for the id:

```
POST /api/feedback
{"message":"x","createTicket":false,"sdkUpload":false,"feedbackId":{"$ne":null}}
```

The response was a normal presign, but the key carried the caller's own user id and a timestamp
that was not a submission of mine. The account was days old and the timestamp was years old.
The operator had matched a stored feedback record belonging to another user, and the presign
reused that record's timestamp.

The field is a string, so a regex operator partitions the id space. Sixteen prefix probes,
`^0` through `^f`, returned sixteen distinct real submission timestamps spanning multiple
years. Deeper prefixes walk further into the collection. That is match dependence: the returned
value is a function of the pattern's content, which nothing except query-layer selection
produces.

The lookup cannot be constrained to a chosen user. Supplying `userId`, `externalId` or `user`
alongside the operator was ignored, the same first-matching record came back, and the presign
key is always built from the caller's own user id. So the injection discloses timestamps, not
identities. What it removes is the guessing barrier. The attacker still needs the victim's user
id, but now tries only timestamps that exist, using the 200-versus-403 oracle and the absence of
anonymous-read throttling already measured. I enumerated timestamps only and did not construct
or fetch any other user's key.

The injection is the same missing string type check reported on other handlers. The fix is one
`typeof === 'string'` guard, plus an ownership check.

## The assumption I flagged

The targeted version of this attack requires knowing the victim's user id, and I had no proven
way to obtain an arbitrary user's id. Registration and sign-in responses return the caller's
own id, which is not the same thing.

Two candidate routes existed and neither was confirmed. One API response carries an owner object
including an id, which would yield a site owner's id to anyone holding that location's access
code. I had not verified that field was server-populated and did not test it, because doing so
needs a valid access code and I hold none. I did not brute-force a stranger's code to obtain
one. The vendor can settle it in a minute by reading the join handler; if the field is
server-populated, the identity prerequisite falls to a five-digit brute force. Separately, any
support ticket or export pairing a user with their id supplies it internally.

## Scope limits

There is no mass harvest. Anonymous listing is denied, and the authenticated role that any
registered user can assume returns access denied on both list and object read. This is a
per-object public grant, not a public bucket. The key is still derived from a disclosed
identifier plus an enumerable timestamp, so key guessing is not a valid mitigation either.

## How the bundle gets built

Useful for whoever has to find the code. On a rooted test device, the app keeps its own log
table in a local SQLite database, with columns for tag, date, message and level. Submitting
feedback gzips that content into the app's external files directory, and a second table records
the exact file path of the queued upload, which is what ties the file on disk to the object in
the bucket. The presign returned for that upload carries the public-read ACL in its policy
conditions, along with a content-length range of up to a gigabyte. The policy's `starts-with`
condition pins the key to the caller's own prefix, so no one can overwrite another user's
object.

One detail matters for the fix. Their HTTP logging interceptor already redacts the authorization
header correctly, and shows it blanked out in the log. The raw token is written by a completely
different call, under its own tag, and the whole login response is logged by another. The
redaction control exists and works, and is bypassed by separate log statements, so hardening
the interceptor alone would not have closed this.

## Remediation

Two independent defects, and either one alone closes the takeover path:

- **Stop writing credentials to the app log.** The access token, refresh token, card metadata
  and the service API key should never reach that table.
- **Remove the public-read ACL from the presign.** Store the objects private and serve them to
  support staff through a short-lived presigned GET or an authenticated proxy.

Beyond that: revoke the credentials already exposed rather than waiting for them to expire.
Refresh tokens in these bundles are not rotated on re-issue and survive both a password change
and a password reset, so containment means deleting those refresh tokens server-side and making
the existing objects private. Fixing the presign does not retroactively protect them. Rotate
the service key on the assumption it is already public, tighten the content-length range from a
gigabyte to something realistic, add the string type guard on `feedbackId`, and use random
object keys as defence in depth, though the ACL is the real fix. Another upload endpoint
returned the same presign pattern, so the public-read default looked systemic across their
upload flows rather than specific to this feature.

## Vendor response

They pushed back on the blast radius, on two grounds: the uploading user can already see their
own token through a proxy, so the bundle shows them nothing new, and guessing another user's
bundle name is unlikely. The first is true, but the exposure is to everyone else who can read
the object, not the uploader. The follow-up answered the second: the timestamp set is
enumerable through the `feedbackId` operator, so the key does not have to be guessed. Listing
remains denied, and they are right about that bound.
