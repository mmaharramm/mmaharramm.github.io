---
title: "Missing Permission Guard on an Admin Promotion Route"
date: 2026-12-25 06:03:00 +0100
categories: [disclosures]
tags: [bug-bounty, authorization, privilege-escalation, javascript, responsible-disclosure]
permalink: /missing-function-level-authorization-admin-promotion/
icon: fa-user-plus
excerpt: "Twenty two of twenty three admin routes refused a plain user account. The promotion route did not, and the test that would have settled how far it went was the one test I was not willing to run."
published: true
---

The admin API on this host enforces permissions per route, and it does so almost everywhere. One
route was registered outside the guarded group: the action that promotes a user to administrator.

A plain self-registered account, owning nothing, was not rejected by that guard. It got through
to input validation, and then to a user lookup.

## Finding the routes in the first place

The admin console is a single-page app that code splits, and the main bundle refers to its lazy
chunks only through a webpack hash map. Read the main bundle alone and you see a fraction of
the application.

Pulling the map out is one grep:

```sh
grep -oE '"static/js/"\+[^;]{0,400}' main.<hash>.js
```

That returns the chunk id to hash mapping: nine lazy chunk ids, each mapped to a hash and thus a
publicly fetchable filename. The nine chunks came to roughly 4.5 MB together and exposed roughly
sixty admin routes the main bundle never mentions.

The call site for the promotion action built its path by concatenating a base string with the
user id and the action name:

```js
const base = "<api base>/manage-admins";
const path = base + "/" + userId + "/convert-to-admin";
```

The surrounding router mounting gave the full path. That gave the real shape:

```
POST /web/users/manage-admins/<user id>/convert-to-admin
{"locations":["<location id>"],"type":2}
```

There were two dead ends before that. A guessed path with the user id directly under users,
`/web/users/<id>/convert-to-admin`, returned 404. Another guess put a placeholder service name
in the path and returned 503. I first read that as the upstream being unavailable; a control
against `/web/zzz-not-a-real-route` also returned 503, so on this host an unmatched path returns
503, and the 503 said nothing about whether the route existed.

I tested 23 of the recovered routes with a plain account that had self-registered and owned
nothing. Twenty two returned 403. One did not.

## The evidence that this was a gap

A single 403-less route is not much on its own. What makes it a finding is its neighbours,
tested with the same token in the same session.

- **No token at all:** 401, so authentication is required.
- **The sibling route**, `.../<user id>/send-reset-password`, identical path shape, identical
  non-existent user id: 403, "you don't have enough permissions to access this resource".
- **The parent route**, `POST /manage-admins`: the same 403.
- **The promotion route, empty body:** 422, "Locations is not specified".
- **The promotion route, with a well-formed but non-existent user id:** 404, "User not found".
- **The promotion route, with a 24-character non-hex id or a too-short id:** 500, a cast error.

A field validation error can only be produced after the guard stage. The middleware exists, is
wired into this exact namespace, and on the neighbouring routes it runs before the lookup. On this
one it does not.

Varying only the target id changes the response: a well formed id with no matching user returns
404, while an uncastable id returns a cast error. A check on the caller would be indifferent to
the target and would answer identically every time. Instead the response tracks the castability
of the input I supply, so the handler is casting and querying it.

Every request in the report used a user id and a location id that cannot exist, so no real
record could be affected.

## The test I did not run

What is proven is that the request reaches the handler without the route-group guard running.
What is not proven is that the handler performs no authorization at all. If the handler is
ordered validate, find user,
check permission, promote, then my deliberately non-existent user id would 404 before ever
reaching that inline check. That produces exactly what I observed, and a real user id would
come back 403, and there would be no bug here.

The only test that separates those two cases is sending a real user id. That request writes to
production authorization state. It puts an unauthorized administrator into a live roster, and I
could not undo it, because only they can remove an admin.

Their rules of engagement ask researchers to consult first in that situation, so I stopped
there. The report asked one of their engineers to read the handler and say whether a check runs
after the lookup. I offered to demonstrate it end to end against my own throwaway account in
a coordinated window.

I also flagged a second limit. Their client posts a type field, but it is not required server
side, and I could not recover a role enum from the bundle. So I had not verified what privilege
level a successful call actually confers. I called it administrator because that is the
endpoint's name and the console's purpose, not because I observed the resulting role.

## What the tier would have granted

What else lives in that same namespace, on the same public load balancer, all of it correctly
refused to my token by the permission check that covers this namespace: the full user roster,
resolving a user's email address, resetting an access credential, payment and subscription
control, and device administration including firmware deployment.

So if there is no inline check, an attacker with a plain account could reach the functions behind
that check. The only precondition would be knowing a valid user id, which an attacker has,
because their own id is a claim inside their own token. Free self-service registration would be
enough to self-promote.

## Vendor response

Their reply said the role the endpoint grants is weaker than its name suggests. The report had
said it bypassed a group guard and that I had not observed what the role confers.

## Remediation

Apply the same middleware the parent and sibling routes use to this handler. Audit the router
for other handlers registered outside the guarded group, since one escapee implies the
registration pattern allows it. Enforce authorization on the action rather than on the parent
route, so a directly addressed sub-route cannot step around a group guard.

Separately, decide whether that admin surface should be reachable from the public load balancer
at all.
