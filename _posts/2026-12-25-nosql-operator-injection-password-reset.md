---
title: "NoSQL Operator Injection on a Password Reset Endpoint"
date: 2026-12-25 06:02:00 +0100
categories: [disclosures]
tags: [bug-bounty, nosql-injection, mongodb, account-takeover, waf-bypass, responsible-disclosure]
permalink: /nosql-operator-injection-password-reset/
icon: fa-key
excerpt: "The reset completion endpoint looked up a token with no type check, so an operator could select the record instead of a value. It was the second operator injection on the same API, and the one that rewrites a credential."
published: true
---

This is the second operator injection I found on this API, and it is the more serious of the
two. The [refresh endpoint one](/nosql-operator-injection-session-refresh/) issues a session.
This one targets the credential itself.

The password reset completion endpoint takes a token and a new password, with no
authentication, which is correct for a reset flow. The token value reached the MongoDB query as
an object rather than as a string, so a query operator could be substituted for it. The
database then picks the record by pattern, and the endpoint sets that account's password to
whatever the request specifies.

## The WAF, and why it did not help

I found the path in the admin console's JavaScript bundle, in one of the lazy-loaded chunks
rather than the main file. The console's password reset screen builds the request with a
`token` field and a `password` field. The path is on the `/web` mount; the similarly named path
under `/api` is not a route at all, and answers with the pre-routing 401 that this API returns
for both protected and unknown paths.

There was an edge WAF in front of the `/web` paths, and it blocked a bare operator. Sending one
directly came back 403 from the load balancer with no application header on the response, so the
request never reached the app.

At the time of the first probes it was defeated by duplicating the JSON key:

```json
{"token":"<32 a's>","token":{"$regex":"..."},"password":"..."}
```

Express keeps the last occurrence of a repeated key. The WAF matched the first. The request
passes the edge looking harmless and arrives at the handler with the operator active, which
shows from the response coming back from the application rather than the load balancer.

I reported this as the reason the injection was reachable rather than as a finding of its own.
Blocking it at the WAF was the obvious short term response, and it did not hold: a body that
arrives compressed or in an alternate character encoding is not seen by a byte-level edge rule.

## Proving it without changing anyone's password

The hard part of a finding like this is proving the value reaches the query layer without
sending anything that could select a real reset record. A match here rewrites a password, so
every payload had to be either uncompilable or incapable of matching a stored token.

**Baseline.** A well-formed token value that exists nowhere returns 422 `Invalid token`.

**Operator past the WAF, matching nothing.** A duplicated key carrying
`{"$regex":"^zzzzzzzz"}` returns the same 422, from the application this time. The pattern is
valid and matches nothing, so no record was selected.

**Password validated first.** Omitting the password with a scalar token returns 400 `Password is
not specified`. That is a different response from the lookup miss, so it shows the password
presence check runs before the token lookup and that the 422 is a real lookup result.

**The invalid-regex pair.** `{"token":{"$regex":"("}}` returns 500, both at the start and at the
end of the run. The same with `[`.

My first argument from that 500 was that the pattern was being compiled. That argument was too
quick. An application that builds `new RegExp` from request input would also throw on `(`, so a
500 alone does not separate a query engine from application code. The probes that did separate
them were these:

| `token` value | Response | What it rules out |
|---|---|---|
| `{"$regex":"^zzzzzzzz"}` | 422 `Invalid token` | rules out "an object in the field always 500s" |
| `{"$regex":{"nested":"obj"}}` | 500 | see below |
| `{"$regex":["a","b"]}` | 500 | see below |
| scalar token, `{"$regex":"("}` as the password | 422 `Invalid token` | rules out "a bad regex anywhere 500s" |

JavaScript converts any value to a string when building a regular expression. An object becomes
the literal text `[object Object]` and an array becomes its comma-joined elements. Both are
valid patterns and neither can throw. So if the application were calling `new RegExp` on the
request value, the nested object and the array would return the same 422 as the valid pattern.
They returned 500 instead. A non-string argument to `$regex` is rejected only by a query layer
that recognises `$regex` as an operator and type-checks its argument. That is the claim the
report made, and it did not lean on the single 500.

Every one of those probes was also match-safe. The nested object coerces at worst to
`[object Object]`, which cannot appear in a hex reset token; the array to `a,b`, which cannot
either; the invalid patterns cannot compile; and the valid pattern would need a token starting
with eight `z`s. Nothing could be selected and nothing was written.

**The negative control on a field that is not queried.** Sending the same invalid pattern in
the `password` field on the login endpoint, where passwords are hashed and compared rather than
queried, returns an ordinary 422. So the 500 is specific to the queried field, not a general
failure on unusual input.

## Matching a record on the sibling endpoint

Parse-time behaviour proves the query layer treats the value as an operator. It does not prove
the operator can select a real record. The reset endpoint cannot test that safely, because a
match rewrites a password and locks out the owner. The forgot-password endpoint on the same
mount uses the same email lookup and, on a match, sends a reset mail to that address. I tested
selection against my own address there.

- My own registered address: 200, 144 bytes, the "record found" response.
- An address that does not exist: 422, 167 bytes, the "not found" response.
- A duplicated key whose plain value was the nonexistent address and whose operator matched my
  own address: 200, 144 bytes.
- The same with one extra character in the pattern: 422, 167 bytes.

The plain key named an address that the previous request shows does not exist. The platform
still answered "record found". The extra-character control shows that a valid regex object
alone is not enough: the pattern has to match.

## Not completing the chain

I did not send an operator capable of matching a reset record, on the reset endpoint, to any
account including my own. A payload such as `{"token":{"$regex":"."},"password":"..."}` would
have set the first stored reset record owner's password. I did not run it, and no completed
reset is part of this finding.

That leaves one step inferred rather than observed: that the reset handler, on selecting a
record, writes the password to the account that owns it. That is the endpoint's documented
purpose, and the code path is the same lookup that selected a record on the sibling endpoint.
It is still an inference and the report labels it as one.

## Impact

An attacker needs nothing at all. No account, no credentials, no stolen token, no victim
interaction, no knowledge of who the users are. One unauthenticated request sets an arbitrary
customer's password to a value they choose, and then they sign in through the front door like
anybody else.

Reset tokens are 32 hex characters, so a one or two character anchored pattern partitions the
whole reset token collection, and an unanchored pattern matches every record in it. There is no
rate limit to exhaust and no secret to guess.

Two things make this materially worse than the refresh endpoint injection:

- **It is persistent.** It changes the credential, so revoking sessions does not undo it.
- **It is destructive.** The legitimate owner is locked out of their own account and has to
  contact support to recover it.

The same user store serves every account type, so the higher privileged business accounts are
reachable by the identical request.

## Stating what was proven and what was not

Proven: the endpoint is unauthenticated; at the time of testing the WAF was bypassable by
duplicating the JSON key; the token value is interpreted as a query operator by the query layer
rather than coerced to a string, with the valid-pattern and wrong-field controls above; and on
the sibling forgot-password endpoint an operator selects a real record by pattern rather than by
value, against my own address.

Not executed: an operator that matches a stored reset record, on the reset endpoint, which is
the same request as the safe probes above with a wider pattern.

## Remediation

Validate the token as a string before it reaches the query, rejecting objects and arrays
outright, in the route's validator, on this endpoint first because it rewrites credentials. The
same check belongs on forgot-password's email field, on login's email field, and on the refresh
endpoint, which had the same missing guard.

Do not rely on the WAF, for two separate reasons. An edge rule can only inspect bytes it can
see, and a compressed or re-encoded body carries no literal `$` for it to find. And the fix has
to run after the body parser has decoded the request, which means in the application.

Beyond the type check, look the reset token up by exact match on an indexed unique field, make
it single-use, and fail closed unless exactly one record matches. Given this had been live,
outstanding reset tokens should have been invalidated when the fix shipped.

## Vendor response

They accepted this together with the refresh endpoint injection as one root cause. Their note
said these endpoints belong to the legacy authentication scheme they are migrating away from.
