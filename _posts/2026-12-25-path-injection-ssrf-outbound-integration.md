---
title: "Path Injection into an Outbound Request, Relayed with the Platform's Own Credential"
date: 2026-12-25 06:08:00 +0100
categories: [disclosures]
tags: [bug-bounty, ssrf, path-traversal, authorization, responsible-disclosure]
permalink: /path-injection-ssrf-outbound-integration/
icon: fa-right-left
excerpt: "A value from the request body was concatenated into the URL of an outbound call to a third-party provider. A traversal in that field let any registered account choose the path, and the backend attached its own API credential to whatever it fetched."
published: true
---

One endpoint took an identifier from the request body and concatenated it, with no validation
and no path normalisation, into the URL of an outbound HTTPS request the backend makes to a
third-party data provider. The upstream response body was then relayed back to me verbatim.

Sending `recordId = "../../../../"` made the server fetch the provider's site root and return
63,154 characters of it. I chose which path on the upstream host the server requested, and the
server attached its own API credential to the request.

The call site came from the admin console's client bundle, which posts three fields to the
service path: an authorisation number, a token, and the identifier. Only the identifier reaches
the URL. The handler's own precheck names the token field as required, and a body containing
only the identifier bypasses that check and issues the outbound request anyway.

A plain account from the public signup was enough. The route also had no role check, which was
a separate report, because fixing the permission check does not fix the interpolation and
fixing the interpolation does not fix the permission check.

## Establishing that the response means something

Four controls before the finding.

- **The token is live and unprivileged.** Profile returns 200 for a role 1 account with no
  sites.
- **The role gate does fire on this token elsewhere.** A neighbouring admin route returns 403
  and exactly 203 bytes.
- **Absence control on the same prefix.** A fabricated path under it returns 404 and 9 bytes,
  so the prefix does not answer 200 to anything.
- **The handler's own precheck.** An empty body returns a 105-byte validation error saying a
  token field is required.

Then the isolator. A fabricated scalar in the injected field bypasses that precheck and an
outbound call happens anyway:

```json
{"message":[{"msg":"Request failed with status code 404"}],"responseCode":"ERR_BAD_REQUEST"}
```

That is the HTTP client error from the backend's own outbound request, relayed verbatim. Two
different fabricated scalars return byte-identical envelopes, so the response does not vary
with an ordinary value. The only input that changed the outcome was the one containing path
syntax.

## The finding

```json
{"recordId":"../../../../"}
```

200, 65,437 bytes, with the provider's own front page inside the response envelope.

From there the path is mine to choose. The next question is what the backend's credential
reaches. Addressing the provider's v2 API collections with an identifier that cannot
exist returned successful, empty result sets rather than 401 or 403.

An unauthenticated caller does not get an empty collection from an authenticated API, they get
rejected. So the credential was attached by the backend, and the requests were made as the
platform.

## Proving the credential

A 400 from the upstream only tells you the endpoint parsed your parameter. It does not tell you
an authorization check passed. I checked that two ways.

First, the provider's own published authentication documentation, which the relay also fetched,
states that every endpoint requires an API token. A successful response from a token-required
endpoint is therefore not something an anonymous caller gets.

Then I took the baseline directly. Three unauthenticated requests sent straight to the provider,
carrying no credential of theirs or mine, addressing only a fabricated identifier:

- the collection endpoint returned 401, "you are not using a valid token"
- the exact path and query I had relayed returned the same 401, so the filter does not bypass
  their authentication
- a fabricated collection name returned 404, which is the control that makes the 401 mean
  authentication rather than routing

Through the relay, that same path returned 200 with an empty collection.

The relay also demonstrated that the caller's own credential is ignored. The same traversal
sent with a garbage token field, an empty one and no such field at all produced the same
response.

## Building an oracle before reading anything into status codes

A status code needs both poles. Three endpoints I had already proven present each answered 400
on a malformed identifier, while three invented endpoint names answered 404. One of the invented
names was a prefix of a real one and still returned 404, so the upstream router is not prefix
matching.

Present endpoint gives 400, absent endpoint gives 404. On that oracle I could map the reachable
surface without pulling any data, and nine of the twelve bulk export templates referenced by
the platform's own response turned out to be reachable through the relay.

Three of them took their identifier as a path segment rather than a query parameter, and in
that form a known-present route and a nonexistent one both answer 404. A test with no power to
detect presence is not a negative result, so I recorded those three as inconclusive. The
vendor's upstream request log would settle them, since it records every path the relay fetched.

## Where I stopped

Every probe for the reachability map carried either a fabricated identifier or a filter that
cannot match. Every probe also used a nine-digit identifier where the provider's real ones are
six and seven digits, so the identifier was outside the namespace rather than merely absent
from it.

There was one exception, found while rechecking the export templates before sending the report.
The identifier parameter cannot match, but an empty value is not rejected: three bulk export
templates treated an empty filter as no filter and returned bodies. With the parameter present
and empty, the bills CSV, line items CSV and billing summaries exports each returned HTTP 200,
with bodies of 237,563, 602,208 and 31,465 bytes. Probing that namespace stopped at the first
body. I did not read, print, store or re-request any of the three; what I know is their size,
that they were not the error envelope, and the template name. The absence control in the same
run returned 404 and one other template still answered upstream 400.

That matters because the rung above the map is fetching one of those files with a real
identifier, and on those three templates the empty filter reached a body without one. I did not
make that request. The identifiers those URLs take are the ones handed over by the 444-record
response described below.

For the two accounting collections in the provider's documented route map, I sent only the
single-record form with an unmatchable identifier and got 404, which by the control above means
nothing in that regime. I did not send the list form. On every other collection the list filter
is honoured and an unmatchable value returns an empty set, but I had not verified it for those
two, and if the filter were ignored the request would pull real billing records out of the
tenancy under the platform's credential.

The calibration involved eight unauthenticated requests sent directly to the third party across
two occasions, each carrying no credential and addressing only fabricated identifiers, each
returning nothing but a 401 or 404 error envelope. They were sent to measure the upstream's
behaviour, not to test the third party, and nothing authenticated or state-changing was sent
there.

## Bounding the finding

Several things this was not, each measured.

**The host is not mine to choose.** Absolute URLs and protocol-relative forms both returned the
unchanged error envelope, and an unresolvable host would have surfaced as a DNS error rather
than an HTTP status. I ran sixteen host-breakout forms in one batch, including encoded
traversals, doubled dots, semicolon segments, userinfo breakout, backslash and mixed slash
forms, null byte and tab prefixes, a bare host and port, and the cloud metadata address both as
a path segment and as a traversal target. All sixteen returned the unchanged envelope, and the
known-good traversal fired at the end of the same run as a positive control. This is a
path-scoped SSRF against one fixed upstream, with no internal reach and no metadata service.

**The outbound request does not use a token I supply.** The same traversal sent with a garbage
credential field, an empty one, and no such field at all returned identical responses. Whatever
credential travels on that call is theirs.

**It is not header injection or request splitting.** A raw newline, space, tab and DEL byte,
each escaped so the byte reached the handler, all returned the byte-identical envelope. A
locally thrown unescaped-characters error would have produced a different message, because this
handler relays the error text verbatim. So the value is percent-encoded before interpolation
for everything except path syntax: slashes and dots pass through, control characters do not,
and a backslash also passes through as a separator.

**Only one field is injectable.** The other field the console sends to this endpoint returned
the same response as an empty body, so it does not even bypass the precheck. An unknown field
is not spread into the request either.

**Integrity is structurally N, not just untested.** The relay issues a GET. A documented
POST-only endpoint came back 405 in the same run where a GET-able sibling came back 404, so the
oracle discriminates. That 405 means every mutating endpoint the provider publishes is out of
reach of this vector rather than merely untried.

## Scope

The impacted component is a separate tenancy on a separate provider, with a credential issued
by a different identity system, held in a different settings page, and revocable only there.
Nothing about my session on the platform is known to that system.

Six accounts and eight tokens all returned the same traversal while a per-token permission
check refused them elsewhere on the same prefix. The relay reached authenticated collections
and bulk export templates, and it issues a GET, shown by a documented POST-only endpoint
answering upstream 405 in the same run where a GET-able sibling answered 404.

## Why the preconditions were cheap

The identifier space is not a barrier either. The same unprivileged account can read 444
records from the sibling endpoint, every one carrying an upstream authorization identifier, 20
distinct values, all six-digit numerics. That endpoint is the missing-authorization finding in
[another report](/missing-authorization-admin-mount/).

The records also carry 305 fully formed upstream URLs, all of them download links for the export
templates. An attacker does not need to know the provider's API shape. The platform's own
response hands them finished download URLs, and the relay fetches them under the platform's
credential.

The relay also reads the provider's documentation index at the site root: 61,394 bytes
enumerating the whole surface with its verbs.

## Remediation

1. **Validate the identifier against the format the upstream actually uses** before it goes
   near a URL, using an allowlist rather than a denylist, and encode it as a path segment rather
   than concatenating. A denylist is not sufficient: a backslash traversal `..\..\..\..\`
   resolved exactly like `../../../../` and returned the same 65,437-byte page, because the URL
   parser treats both characters as separators.
2. **Attach the permission middleware to this service.** Its responses were the only ones on
   that mount omitting the correlation id every other endpoint returns, which is consistent
   with it sitting on a different middleware chain. That is not a complete search key: two
   other routes on the same mount also answer 200 to an unprivileged token and both do return
   the correlation id, so grepping for the missing field finds one service and reads as an
   all-clear when there are at least three. The audit that answers the question is which
   handlers the middleware is actually bound to, route by route.
3. **Audit the other handlers on the same prefix.** A sibling endpoint, sent an empty body by
   the same zero-entitlement account, returned a gateway timeout after 99 seconds while a
   malformed body came back in 0.38 seconds, so the handler is entered and the stall is inside
   it.
4. **Do not relay upstream response bodies to API clients.** Return a normalised result object,
   and run the token precheck before any branch that can issue an outbound request.

One detail that changes what a fix has to cover: the credential is not appended after the
injection point. A trailing fragment marker, which drops everything after it before the request
leaves the server, still returned the successful empty collection, while the same character
percent-encoded so it stays inside the query string changed the upstream's answer. So the
credential travels outside the path I control, which means it is attached to every path I
choose on that host, not only the ones that look like legitimate lookups.
