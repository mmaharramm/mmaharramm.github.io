---
title: "NoSQL Operator Injection on a Session Refresh Endpoint"
date: 2026-12-25 06:01:00 +0100
categories: [disclosures]
tags: [bug-bounty, nosql-injection, mongodb, authentication, responsible-disclosure]
permalink: /nosql-operator-injection-session-refresh/
icon: fa-arrows-rotate
excerpt: "An unauthenticated refresh endpoint took a token, dropped it into a Mongo query without a type check, and handed back a session for whichever record the pattern matched."
published: true
---

The refresh endpoint on this API takes a refresh token in the body and returns a session. It
needs no authentication, which is correct for a refresh flow and is also what makes everything
below pre-auth.

The token value was interpolated into a MongoDB query as an object instead of being checked as
a string. So you can hand the database a query operator where it expects a value. The lookup
then matches by pattern rather than by equality, and the endpoint mints a session for whoever
owns the matched record.

No account, no credentials, no victim interaction, and no knowledge of any token required.

## Finding the two mounts

The path came out of the HTTP interface definitions recovered from the published Android app. A
contract for the refresh call named the path and a request object with a single `token` field. The
`/api` mount was the obvious one. Reading the desktop console bundle showed a second registration
of the same handler on a `/web/users/...` path, so I tested both. Every probe below was sent to
both, unauthenticated, and both behaved the same way.

A normal refresh body sends a 512-character hex token and receives `access_token` and
`refresh_token`. With an empty body the endpoint answers 422 "Token is not specified". A
well-formed 512-character value that exists nowhere answers 422 "Token was not found". Those are
the two boundaries the probes rely on.

## The oracle that made it provable

The handler has two distinct failure messages, and the difference between them tells you
exactly how far execution got before it died.

- A value matching no record returns `Token was not found`.
- A value matching a record whose user cannot be resolved returns `User does not exists`.

That difference is the whole reason this could be proven without touching a real account. One
message means the lookup failed. The other means the lookup succeeded and the failure happened
later.

## Walking it up

Every request below was sent with no `Authorization` header at all.

**Baseline, my own valid token.** 200 with a session. This establishes the endpoint is
unauthenticated.

**Baseline, a well formed value that exists nowhere.** 422 `Token was not found`. This is what
"no match" looks like.

**An operator that excludes my own record:**

```http
POST /api/users/auth/refresh-token
Content-Type: application/json

{"token":{"$ne":"<my own token>"}}
```

422 `User does not exists`. The message changed, so execution got past the token lookup and
died resolving the user. A record was found, and it cannot be mine, because my own token is
excluded by construction and my user exists. It had landed on a record whose user was gone.

**A different operator**, `{"token":{"$exists":true}}`, behaved identically, and so did `$nin`.
So this was not specific to one operator. The field simply was not type checked.

**The one that returns a session:**

```http
{"token":{"$regex":"^<first 12 characters of my own token>"}}
```

200, with a session whose `userId` claim was my own account. The value reached the query engine
and was evaluated as a pattern.

## The controls that try to break the conclusion

Each of these four observations was run to rule out an alternative explanation.

- `{"$regex":"^zzzzzzzzzzzz"}` against a hex-only field returns `Token was not found`. The
  pattern really is being applied, rather than the object being ignored or stringified.
- `{"$in":[]}`, which matches nothing by construction, returns the same.
- `{"$in":[my own token]}` and `{"$eq":"my own token"}` both return my session, which is what
  must happen if operators are evaluated.
- Adding unrelated fields to the body, with or without operators in them, changes nothing.
  That rules out the competing theory that the whole request body is merged into the query.
  Only the token field is read.

Any one of those alone is weak. Together they close the innocent explanations.

## Impact

An attacker needs nothing. No account, no credentials, no leaked token, no victim interaction,
no idea who the users are. One unauthenticated request containing an operator returns a working
session for a customer.

An anchored two character pattern matches essentially any stored token, and the lookup returns
the first match. There are only 256 such prefixes, so sweeping them is the entire cost of the
attack, and each is expected to land on a different account.

The session returned is the same one a normal login issues, so it carries the full account:
profile and contact details, saved payment methods, usage history, the ability to run up
charges, and the ability to delete the account. Because the same endpoint serves every account
type, nothing in the flaw limits it to ordinary users. The higher privileged business accounts
on the same backend are reachable by the identical request.

One incidental observation from the same work: refresh tokens were not rotated or invalidated
on use or on re-login. A token issued at one login still authenticated after a later login had
issued a new one.

## The request that went further than I meant it to

While running the falsification controls I sent a broad pattern, expecting the same
`User does not exists` that its sibling operators had all returned, because those had
consistently landed on one orphaned record. It matched a different record instead, one
belonging to a live user, and the server returned that user's session.

The session was never used. No request was made with it, it was never written to disk, which I
checked afterwards, and nothing about the account was kept. I stopped that line of testing and
put it at the top of the submission, with an offer to supply the exact timestamp so they could
correlate it against their logs. I did not re-send that broad operator afterwards, and I did not
sweep for further sessions. The later regression checks used a scalar, a matching-nothing pattern
and an uncompilable one, none of which can select a live record.

The accidental match closed the last inferential step in the report. Before it, I could prove
the endpoint was unauthenticated, that operators were evaluated, and that they selected records
that were not mine, with "a matched record whose user exists yields that user's session" left
as inference. After it, that was an observed fact.

## Remediation

The fix stated in the report was to require a string in the handler: check `typeof token ===
'string'` and reject objects and arrays before the value reaches the query, on both mounts and
on the reset endpoint first because it rewrites credentials. The same guard belongs on every
request value that enters a query, since the same missing type check produced other instances
on the same API. That is a framework-level change, not four patches.

Beyond the type check, look the refresh token up by exact match on an indexed unique field, and
fail closed if the lookup returns anything other than exactly one record. Given this had been
live and tokens were not rotated, existing refresh tokens should be invalidated when the fix
ships.

## Vendor response

They merged this with [the password reset injection](/nosql-operator-injection-password-reset/)
as one root cause. Their note said these endpoints belong to the legacy authentication scheme
they are retiring, and that deletion of the endpoints would be the ultimate fix.
