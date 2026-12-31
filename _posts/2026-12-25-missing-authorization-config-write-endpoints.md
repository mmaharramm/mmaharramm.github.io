---
title: "Write Access to Billing and Device Configuration From the Lowest-Privilege Account"
date: 2026-12-25 06:09:00 +0100
categories: [disclosures]
tags: [bug-bounty, authorization, idor, responsible-disclosure]
permalink: /missing-authorization-config-write-endpoints/
icon: fa-sliders
excerpt: "The read endpoint for a site's configuration enforced authorization. The write routes for the same resource did not, so an account that could not read a site's configuration could overwrite it."
published: true
---

The read endpoint for a site's configuration enforced authorization. The write routes for the
same resource did not, so an account that could not read a site's configuration could overwrite
it.

The routes came from the admin console's client code. A lazy-loaded chunk in a console rebuild
carried three write calls against the same base path as the read endpoint: two update routes and
a create route. The client code was the only place they appeared, since the console does not link
them from a page.

A self-registered account with no assigned sites could set a site's per-unit billing rate and
its device load configuration. The caller supplies the site id and it is trusted outright. The
stored document that comes back carries an empty owner field, so the record is not bound to the
caller at all.

## The contradiction, in two requests

Same account, same site id, same service:

```
GET  /web/<service>/get-config/000000000000000000000000
  -> 403 "You do not have access to this location"

PUT  /web/<service>/update-rate
  {"locationId":"000000000000000000000000","unitRate":0.0001}
  -> 200 "Information updated successfully"
```

An account that cannot read a site's configuration can overwrite it. The same gap was present on
the second update route and on the create route, which answered an empty body with a validation
error rather than a refusal.

The middleware plainly exists. Four other routes across the same mount return 403 for this same
token, including the read endpoint above. It is simply not attached to the write routes.

The remaining control: without the authorization header a write returns 401, and a neighbouring
route with the same bearer returns 403 for a live account. So it is not a public route, and the
permission layer works elsewhere. It is missing on these leaves specifically.

## The account

Registration on that API was open, unauthenticated and passwordless. One request creates an
account and returns a token with role 1 and an empty sites array. No password, no email
verification, no entitlement of any kind.

The privilege required is real, but it costs one unauthenticated request to obtain.

## Impact

The rate field is the per-unit price charged to end users at a site, so an attacker can change
what everyone using that site is billed. The configuration write covers the load parameters
governing how the hardware at a site operates, including an enable flag.

The write body is trusted field by field. On the update routes the rate accepted a negative
value, a value far below zero, zero and an absurdly large value, and persisted each one; a
non-numeric value returned a cast error, so the field does reach a typed model. The load object
accepted negative current and voltage limits, a zero breaker count, an out-of-range output value,
an arbitrary algorithm label, and ownership and lifecycle flags as ordinary fields. Those are
mass assignment as much as missing authorization.

Because the site id is caller-supplied and unbound, this reaches any site rather than one the
attacker is associated with. The write response echoes the target's stored configuration back,
and the configuration includes the enable flag.

## The writes I did make, and the cleanup I asked for

Confirming this needed writes. Every write went to the site id of twenty-four zeroes, which
belongs to nothing. That created orphan configuration documents rather than touching a real site.
I gave the vendor the document id and the values I had set so they could delete the records. I
sent no further writes after confirmation and did not use a real site id.

No real site, device, session or customer record was read or modified.

## Remediation

Attach the same per-site authorization check the read endpoints already use to the two update
routes and the create route, then audit the remaining write leaves on that mount for the same
gap. Validate the write body against a schema the handler owns rather than binding every field
the caller sends.

The middleware is applied per route rather than per service. A missing attachment is hard to
see: nothing looks wrong in the code, a line is simply absent, and the service around it
behaves correctly.
