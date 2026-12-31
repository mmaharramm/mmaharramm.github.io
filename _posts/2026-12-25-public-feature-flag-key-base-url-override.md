---
title: "A Public Client Key, Trait Writes, and a Flag That Replaces the API Base URL"
date: 2026-12-25 06:11:00 +0100
categories: [disclosures]
tags: [bug-bounty, mobile, android, reverse-engineering, feature-flags, responsible-disclosure]
permalink: /public-feature-flag-key-base-url-override/
icon: fa-flag
excerpt: "The feature flag key shipped in the published app returned the whole production flag set and carried trait-write permission. One of those flags replaced the base URL of the client that carries the user's bearer token, with no host validation. Closed as a false positive."
published: true
---

This is the other finding they closed as a false positive. The disagreement is about what the
flags are used for today against what the client code permits.

The client environment key that ships inside the published Android app also authenticates
against the self-hosted feature flag service, and returns the complete production flag
configuration, 31 flags, to anybody who unzips the app.

One of those flags is a base URL override. In the app's code, an enabled override value is used
verbatim as the base URL of the HTTP client that carries the signed-in user's bearer token.
There is no scheme check, no host allowlist and no suffix test. So the flag is a switch that
redirects an authenticated user's entire API session to any host, and it sits in a control
plane whose read key is public by construction.

## Three poles, so the 200 means something

The key is a string literal set as a header by an interceptor in the decompiled app. An earlier
note assumed the key could only be recovered by capturing traffic from a device. It is in the
decompiled interceptor, and the same environment was served from a host inside the program's
scope. The SDK's own third-party endpoint serves the same data and I did not touch it.

Requesting the flags endpoint with the key returns 200, 5,117 bytes and the full 31-flag set. I
ran three controls in the same batch:

- **No key header:** 401, 82 bytes, an explicit "no environment key header present".
- **A fabricated key of the same 22-character shape:** 404 with a zero-length body.
- **A nonexistent path with the real key:** 404, 83 bytes, carrying a JSON error object.

Three mutually distinct answers. The empty 404 is specifically an environment lookup failure
rather than a generic route miss, which is what tells me the host really parses and validates
the key rather than ignoring the header.

## Following the flag to its sink

Reading a flag is not a finding. What makes it one is where the value lands.

In the decompiled app, the dependency module reads the override flag out of the flag
repository, and if it is enabled with a non-null value, substitutes that value for the
production base URL. The same code exists in the previous release under different obfuscated
names, so it is not something a recent build introduced.

A flag change also restarts the app process. The code compares the observed override entry
against the one already held and, on a difference, relaunches the process. So there is no
"the user would have to relaunch" mitigation in the way. The new base URL is picked up on the
next flag poll.

## What a redirected client actually sends

This is the step that decides the confidentiality impact. I read it in the decompiled client.

The authorize interceptor takes the outgoing request, sets the authorization header to the
current access token, and proceeds. It never reads the request URL. No host comparison, no
scheme check, no allowlist anywhere in the method. So the header is attached to whatever host
the base URL resolves to at that moment. That interceptor sits on the HTTP client shared by
fifteen of the sixteen API interfaces, each built by pairing that client with the same
overridable base, so the redirect is not scoped to one feature. It is the entire authenticated
API surface.

The refresh token follows the same path, and it matters more. Its interface is built against the
same overridable base with the same interceptor, and the token authenticator is registered on
the shared client. A host that answers a single 401 therefore causes the app to post the
refresh token to it.

Their own code points to an omission rather than a property of the HTTP stack. The upload path,
which posts to an absolute URL supplied by a server response, is built on a separate HTTP client
with no authorize interceptor and no authenticator at all. They scope credentials per client
where a foreign host is expected. The pattern is absent on the one client whose base URL is
remotely overridable.

## The half I proved and the half I did not

Turning this into account takeover needs a trait written onto another user's identity, so that a
segment rule flips the override for that person specifically. Two halves.

**The first half is demonstrated.** The published client key does carry trait-write permission.
The write body was:

```
POST /traits/
{"identity":{"identifier":"<identifier I own>"},"trait_key":"<invented key>","trait_value":"1"}
```

It returned 200 and persisted, confirmed by reading the identity back. It works on a pre-existing
identity as well as a new one. The control that makes this mean something is that the same
request with a fabricated key returns 404, so the write is authorised by the published client key
specifically rather than being an open endpoint. I used only identifiers I own.

**The second half I could not settle.** Whether any segment rule in their environment actually
gates the override flag on a trait is configuration I cannot see.

I did try. The identities endpoint reports a per-flag evaluation reason, which gives a usable
oracle: on my identity one flag consistently came back with a split-weight reason while the other
thirty read as default, so the field demonstrably surfaces a non-default evaluation when one
applies. Against that oracle I identified with twenty plausible trait keys and the override
stayed disabled with a default reason for every one.

That is narrowing, not settling, and I recorded it as such. I was guessing key names, and a
rule keyed on something I did not guess, or on a condition that is not a trait at all, would
look identical from outside. It does mean one look at their segment list closes the question: if
nothing gates the flag on a trait, the trait write does not reach another identity.

I also looked for an administrative surface on that host and found none reachable. Nine
administrative and description paths all returned the same static 404 carrying a constant error
id, byte-identical to a fabricated control path. Another non-SDK route in the same batch reached
the application and returned its own auth error: the environment-document endpoint answered 401
with the client key and 401 without it, with the framework's two different messages, so the host
is routed to the app and the admin views are not served publicly. That endpoint wants a
server-side key which no client carries.

The test left 22 traits on identities I own, and I asked for all of them to be deleted. I sent
51 requests in total across three sittings, single-threaded.

## What the key and flag allow

The app's contract with that service is exactly three operations, and none of them writes a
trait. So if the key carries trait-write permission, it is permission nothing they ship needs,
and revoking it costs them nothing.

Regardless of the trait question, a flag that replaces the authenticated API base URL with an
unvalidated string is a large amount of blast radius to leave behind a key that is public by
design.

And it is not the only flag of that shape. Another flag delivered to the same public key reads,
on its name, as disabling a token protection. I did not test what it does, but it sits behind
the same key and the same mechanism.

One more piece of targeting context: identities in their setup are keyed on the platform's own
24-hex user id rather than a random device identifier, which I established from the app's own
diagnostic breadcrumbs on the device.

The segment configuration that would make the override reach another user was never observed.

## Vendor response

Closed as a false positive. Their reply addressed the open question: traits are not used to
influence flags. They also said the token-related flag I had flagged by name is a UX enhancement
rather than auth logic.

That answers the escalation. If no segment rule keys on a trait, the trait write I demonstrated
does not reach another identity. That was the open question in the report. Their own
configuration says no.

The difference that remains is scope: their reply is about the flags' purpose, and mine is about
what the client code permits. The base URL substitution has no host validation, so the control
depends on nobody ever wiring a segment rule to that flag, and on the key's trait-write
permission never mattering. A host allowlist on the substitution makes the whole class inert
regardless, and it is a few lines.

## Remediation, as submitted

- **Validate the base URL substitution against an allowlist of hosts you own.** This closes
  the class independently of everything else.
- **Check whether the client key holds trait-write permission and remove it if so**, since the
  app never writes traits.
- Consider whether the flag service needs to be reachable from the public internet at all.
- Rotating the key does not help on its own, since the new one ships in the next build too.
