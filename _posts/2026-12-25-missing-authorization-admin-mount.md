---
title: "Missing Authorization on Ten Routes Behind the Admin Console"
date: 2026-12-25 06:06:00 +0100
categories: [disclosures]
tags: [bug-bounty, authorization, idor, pii, nosql-injection, responsible-disclosure]
permalink: /missing-authorization-admin-mount/
icon: fa-door-open
excerpt: "An account registered through the public signup, owning nothing, reached ten routes across four services, including one that resolves an email address to a user id and another that resolves that id to a phone number."
published: true
---

A plain account registered through the public signup, with no sites, no devices and no
entitlements of any kind, reached ten routes across four services behind the admin console.

The strongest returned an entire internal inventory in one unpaginated response. Two others
returned other people's personal data, and they chain: the first turns any email address into
an internal user id and a name, the second turns that user id into a phone number, account
fields, a recent activity timestamp and a lifetime billing total.

That second route resolves whatever user id it is handed, with no check that the caller has any
relationship to it. So this is an object-level authorization failure as well as a missing role
check, and the distinction decides the fix. A role check on the console tier alone would still
leave one ordinary user able to read another.

I reported it as one defect in six places rather than as six findings, because it is one
missing middleware attachment and one fix.

The full route table behind the console was reconstructed offline from its client code: 41
routes with no unresolved leaves. The paths came from the main bundle, from constants in a lazy
chunk, and from the published Android app's HTTP interface definitions. Each route was then
measured against the same zero-entitlement account across GET and POST. Twenty of the 22
measured routes returned the permission 403. The exceptions were the routes in this report.

## Proving the gate exists before proving it was skipped

A 200 does not prove a missing check on its own. It might be a public route. So every batch
started and ended with a control: a known-gated route on the same mount, with the same token, in
the same session.

```sh
# Control. The permission middleware is live for this token.
curl -s -H "Authorization: Bearer $TOK" "$BASE/web/<service>/<gated-route>"
# 403, exactly 203 bytes, "You don't have enough permissions to access this resource."
```

That 403 fired at the start of the run and again at the end, with the unprotected routes
returning their data in between. Six more routes on their own client verbs returned the
identical 403 and the identical 203 bytes in the same session, and a wider pass put twenty of
twenty-two measured routes in that state.

The permission exists and applies to this account elsewhere. It was not checked on these
routes.

There was a structural tell as well. Responses on that mount come back in the application's
JSON envelope carrying a correlation id, across ten endpoints in six different parts of the
application. One service's responses did not. That is what you would expect if that service
sits on a different middleware chain from its neighbours.

Authentication itself was enforced. A request with no `Authorization` header returned 401, 89
bytes, "Unauthorized". A bearer token that was not real returned the same 401 and 89 bytes. The
handler only answered the valid low-privilege token.

## The chain that turns an email address into a phone number

Two requests, no entitlement at any point.

```sh
# 1. An address becomes an internal user id.
curl -s -H "Authorization: Bearer $TOK" \
  "$BASE/web/<service>/<email-lookup>?email=<an address>"
# 200. Full name, account type, internal user id, site membership.

# 2. That user id becomes a person.
curl -s -H "Authorization: Bearer $TOK" \
  "$BASE/web/<service>/<user-detail>?userId=<the id from step 1>&locationId=<zero id>"
# 200. Name, email, phone number, account fields, recent activity timestamp,
# session count, lifetime billing total.
```

The site id in the second request is twenty-four zeroes and belongs to nothing. It is the only
parameter that could have confined the caller to sites they administer, and it is not
validated. There is no tenancy boundary in either direction: not on who is asking, and not on
which site they ask about.

**Three responses rule out self-reflection.** The endpoint resolves the id it is given rather
than returning the caller's own record. Measured in one session:

- my own record returns about 400 bytes
- two impossible ids, all zeroes and all `f`s, both return about 370 bytes with every field empty
- a third party's id returns about 410 bytes carrying a name, an email and a phone number my own
  record does not have

Three different responses means the handler is resolving the id it is given.

Email addresses are the cheapest identifier there is, and the deployment model is what makes
that matter. The account population for any given site is not a random slice of the internet.
An attacker does not need the whole user table.

## The route that was invisible to my own inventory

Auditing from the router finds routes the client never names.

A grep for the path of that user detail route across the whole frontend bundle returns
nothing. The call site builds it from two literals joined where it is used:

```js
"".concat("/<prefix>", "/<subroute>")
```

So neither a search for the finished path nor a pass over the route constants ever names it,
and the full string does not appear in any build output. That is why my own inventory missed it
on the first pass.

I checked the only other route written that way rather than leaving them to find it. It is
equally invisible to a client-derived inventory, and it is correctly gated. So invisibility is
not what decides whether a route has its permission check. It only decides whether anyone
auditing from the client ever looks at it.

**The same handler was registered twice**, on two different mounts, and the second registration
was not called by the console at all. Same two parameters, same record, same zero-entitlement
account. Three near-identical paths gave three different answers with one token in one session.
That changes the fix: putting the check on one path leaves the other open. Put it on the
handler, then audit both route tables for other handlers registered twice. There was a second
such pair in the same report.

## The configuration read that only answered for a real id

Another read on the same service took a site id in the path and returned the complete
configuration document for any site it named. Two real ids returned documents of about 2.6 KB
and 14 KB. A valid id that cannot exist returned a 200 wrapper with an empty object and the
message "Unable to get information", and a malformed id returned the same shape. That
nonexistent-id control is what makes the route an object-level authorization failure: different
ids return different documents, and an id that cannot resolve returns nothing.

The route had been recorded earlier as returning nothing, because the first test used a
fabricated id. That negative was a test with no power to find a positive. The document held no
API credential; a search across its leaf fields for a token, key, secret or password found
none.

## A type check missing underneath the authorization one

The user id parameter on the user detail route also reaches the document filter without a type
check, so the same operator injection pattern applies.

- `userId[$eq]=<my own id>` returns my record, byte for byte identical to the plain string form
- `userId[$eq]=ffffffffffffffffffffffff` returns the empty 366 bytes
- `userId[$in][]` carrying that impossible id and mine together returns my record

So the operator is matched rather than stringified, and a set I choose decides which document
comes back.

I did not send `$ne` or `$exists`, because those select with no bound rather than naming a
single record. What I did send was the ordered-comparison form with both bounds closed on one
identifier, which can only match the document I name and is therefore safe to run. Both bounds
on my own id returns my record. Both bounds on an id belonging to nobody returns the empty
response. Both bounds on a second account of mine returns that account's record to a bearer
that does not own it.

Where more than one document matches, the one returned is the lowest id, consistently,
regardless of the order I write them in. So the record returned is ordered rather than
arbitrary, which means somebody holding no identifier at all could open the bound at the
bottom, read the lowest record, move the bound past it and repeat. I did not run that.

The point for the fix is that the permission middleware alone does not contain this route. The
parameter needs a type check too.

## The write verbs

Four of the ten routes change state, and they also reached their own body validators rather
than the permission layer. I measured that with an empty JSON object, so nothing could be
named or created, while in the same batch a known-gated route answered that identical empty
body with the 203-byte refusal. One of the write routes answered the empty body with its own
validation error, 400, not the permission envelope.

I did not send a well-formed body to any of them, and I did not claim they commit.

One detail changed the priority though. The console builds the body for one of those writes
with four fields, and the fourth is the API token for a third-party integration, the one an
operator types into a credential field in the admin UI. So the ungated write handler accepts
not only a site's configuration but the third-party credential the platform uses for that
site. I did not send a well-formed body to test it, so that is a statement about the handler's
accepted body, not about a write I made.

I recommended fixing the write verbs before the reads for that reason.

## A caveat I put at the top of the report

An earlier pass of mine had tested the inventory route and recorded it as protected. It was
tested with POST, which answers with a token error. The GET form on the same path returns the
collection. The `token` parameter in the client's GET call is never read: four requests with
different token values, including an empty one and none at all, returned the same response of
about 700 KB and the identical record ids.

I put that first in the report. A check using POST would conclude the route is protected and
close the report.

## Counting the data

The inventory response was about 700 KB and a little over 400 records, with `next` set to null,
so it is the complete collection and not a page. Those records are not all customers. The field
counts show a few tens of billing relationships spread across some hundreds of individually
addressed sites, with the named contacts being commercial entities rather than private
individuals.

Two more corrections:

- The top-level email and user id fields in that collection look like customer email exposure
  and are not. Across the whole collection they hold two and one distinct values, almost all of
  them belonging to the vendor's own service account. No customer email is disclosed by that
  endpoint.
- About a quarter of the records carried a status field, and all of them belonged to a single named
  counterparty. Because it was one customer I did not treat it as breadth. It mattered only
  because an account status attached to a named party is more than a public address.

The complete collection carried several hundred distinct service addresses and device
identifier sets, thirty-five billing account numbers and several hundred service identifiers.
What comes back from the user routes is a named person, their email, their phone number,
account fields, a recent activity timestamp, a session count and a lifetime billing total. The
record ties a named person to a site and to a recent activity timestamp.

The write routes were measured only at their validators with an empty body; no write was
demonstrated.

## Remediation

Attach the permission middleware to these routes, and add a per-site entitlement check on the
site and user id arguments, so that holding an administrative permission does not imply holding
it for every site.

Put the check on the handler rather than on the path, because at least two handlers are
registered on two mounts each. Then audit the route tables from the router, not from the
client bundle, for the same reason the concatenated path was invisible.

The correlation id difference points at the service sitting on a different middleware chain,
but it is not a search key on its own. Two other routes that answered this account also
returned the field, so grepping for its absence finds one service and reads as an all-clear.
The audit that answers the question is which handlers the middleware is bound to, route by
route.

## One containment route that does not work

This affects the response plan, not the fix. If the answer to an ordinary user reading other
users is that you would remove the account, that does not currently hold. I deleted a throwaway
of mine through their own delete route, and its session kept returning the full inventory
afterwards, while the profile endpoint answered 404 for the same token in the same batch.

That is a separate report with its own defect and its own fix. I mentioned it here so they did
not adopt a containment measure that leaves this open.

## Vendor response

The report was accepted for the family.
