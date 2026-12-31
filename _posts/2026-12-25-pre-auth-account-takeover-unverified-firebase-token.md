---
title: "Pre-Auth Account Takeover via an Unverified Firebase Token"
date: 2026-12-25
categories: [disclosures]
tags: [bug-bounty, account-takeover, authentication, firebase, jwt, responsible-disclosure]
permalink: /pre-auth-account-takeover-unverified-firebase-token/
icon: fa-id-badge
excerpt: "A vendor moved their logins to a new identity provider but left the old one switched on. One known email address was then enough to log in as a user who had never used the old provider. How I found it, what I proved, and what the real root cause was."
published: true
---

<img width="1600" height="900" alt="Two-colour print diagram: a token card with an unticked checkbox travels through a checkpoint whose third verification stamp is left blank, and behind it a row of padlocks falls open one after another." src="/images/disclosures/token-verification-flow.webp" />

## Summary

The target was a consumer mobile app backed by a REST API, with payment methods on file,
location history, personal details, and the same backend serving business accounts alongside
ordinary users.

The vendor was part-way through moving their authentication from Firebase to Okta. New logins
went through Okta. The Firebase path was still enabled on the backend.

That old path accepted a Firebase ID token and logged the caller in as whoever owned the email
address inside it, without checking whether the email had ever been verified. Firebase sign-up
was open to the public, and the web API key needed to use it was published on the vendor's own
Firebase Hosting page.

So the attack was three requests. Register the victim's email address in the vendor's Firebase
project with a password I choose, take the ID token Firebase hands back, post it to the
vendor's login endpoint. The response is a valid session as the victim. No password, no access
to their inbox, no interaction from them at all.

## The setup: two front doors, one of them forgotten

Moving users between identity providers takes time. While it is under way the backend accepts
tokens from both the old provider and the new one, with a plan to switch the old one off once
every user has moved.

I recovered the login request from the published Android app. Its HTTP interface definitions
had a social login request object with exactly two fields, `firebaseToken` and `oktaToken`. The
same pair was wired to both a sign-in and a sign-up path. Seeing the Firebase field still present
in a current build was the first lead; the feature had already moved to Okta in the production
UI, which used an authorisation-code flow with PKCE.

The backend exposed one social sign-in endpoint that took either token:

```http
POST /api/users/auth/social/sign-in HTTP/2
Host: api.vendor.example
Content-Type: application/json

{"firebaseToken":"<Firebase ID token>"}
```

Send `oktaToken` and you were on the new path. Send `firebaseToken` and you were on the old
one. The Firebase path was written earlier and had worked for a year. It sat in the codebase
as something to delete later.

## How I found it

Before that I had been looking at an unrelated lead: a dangling subdomain whose cloud resource
no longer existed. That never became a finding, and it did not lead anywhere. The same round of
static work on the client bundle and the API surface produced negative results on the obvious
direct attacks: no IDOR on the account endpoints I checked, no injection into the login query
that survived the password check. Those negatives are why I moved one layer up, to how the
backend decided who a caller was.

The vendor's web host was serving the default "Welcome to Firebase Hosting" page. Firebase
Hosting serves a project's client configuration at a fixed, documented path:

```
https://app.vendor.example/__/firebase/init.json
```

It returned 200 with the project ID and the web API key. Neither is a secret. They ship in
every Firebase client and Google documents them as public. They only matter in terms of what a
token minted with them is allowed to do downstream.

At that point I had a hypothesis worth testing: if the backend still accepts Firebase tokens,
and I can get Firebase to mint a token carrying an arbitrary email address, then the backend's
only defence is whether it checks that the email was verified.

### Minting a token for an address I did not own

Email and password sign-up was enabled on the project, so anyone could create an identity:

```http
POST /v1/accounts:signUp?key=<FIREBASE_WEB_API_KEY> HTTP/2
Host: identitytoolkit.googleapis.com
Content-Type: application/json

{"email":"victim@example.com","password":"<attacker-chosen>","returnSecureToken":true}
```

Firebase created the identity and returned an ID token and a refresh token. Decoded, the
relevant claims were:

```json
{
  "email": "victim@example.com",
  "email_verified": false,
  "iss": "https://securetoken.google.com/<project-id>",
  "firebase": { "sign_in_provider": "password" }
}
```

This token is not forged and not malformed. Google really did sign it. The signature is valid,
the issuer is genuine, the expiry is fine. Every structural check a backend normally runs on a
JWT passes.

What the token actually says, read properly, is: someone typed this address into a sign-up
form, and nobody has proved they own it. That is what `email_verified: false` means. It is the
field the identity provider gives you so you can refuse exactly this situation.

Posting that token to the vendor's `social/sign-in` endpoint returned 200 with a session:

```json
{"responseData":{"access_token":"<HS256 JWT>","refresh_token":"<token>","firstName":"<the account's name>"}}
```

The access token was an HS256 JWT carrying the matched account's `userId` and `role`. I then
called `GET /api/users/my-profile` with it and got back the same `userId`, the email address I
had registered, and the account's name. An address that did not exist on the platform returned
404, which showed the endpoint was resolving an existing account rather than silently creating
a new one.

### Confirming the boundaries

Before writing anything up I wanted to know how far this went and what it assumed.

The first test account I used had registered with email and password only and had never touched
Firebase. The takeover worked, and the `userId` in the session matched the `userId` from a
normal login to that account. That is the proof I was inside the real account and not a
parallel one created by my request. The password I set on the vendor account was a random value
I never used in the attack path; the Firebase sign-up used a different, attacker-chosen
password.

I also checked whether standard accounts had a Firebase identity already. One call to
Firebase's `accounts:createAuthUri` with a fresh vendor-registered address returned
`registered: false`. Standard registration, meaning the email/password sign-up flow, did not
create a Firebase identity. That is what made the attack apply to the
whole email/password user base rather than only to users who had somehow missed Firebase.

The limit I found is the other side of the same point. An address that had previously signed up
through Google or Apple returned `EMAIL_EXISTS` from the Firebase sign-up call. For those
accounts I could not mint a token this way.

Even though this Firebase method did not work for accounts created through Google or Apple, I
could still take those accounts over through the NoSQL operator injection on the refresh
endpoint, written up in [NoSQL Operator Injection on a Session Refresh Endpoint](/nosql-operator-injection-session-refresh/).
That path did not go through Firebase or depend on a Firebase identity.

## Why it worked on the email/password accounts

The sign-up call only works once per address. Try it a second time and Firebase refuses:

```json
{"error":{"message":"EMAIL_EXISTS","code":400}}
```

On most targets that is where this attack dies. If the victim already has a Firebase identity,
you cannot create one, and you are back to guessing their password.

Here the opposite was true. Production had already moved to Okta. Real users authenticated
against Okta and therefore had no Firebase identity. The Firebase user namespace was
effectively empty, so `signUp` succeeded for the customer addresses I tested.

There is a second consequence. Because I set the Firebase password, I could mint fresh tokens
for that address later with `accounts:signInWithPassword`. So the access did not depend on
keeping the first token.

### Finding addresses to aim at

The takeover needs a known email address. The vendor's forgot-password endpoint answered
differently for registered and unregistered addresses: 200 for a known address and 422 for an
unknown one. Valid customer addresses could therefore be separated from invalid ones without
authentication.

I submitted that as an enabler rather than as a standalone finding. On its own it is a small
information leak. Chained to this takeover it is the targeting mechanism, and it
is the difference between one account and the user base. I wrote it up as a component of the
chain.

## What the session gave me

With the session token I walked the authenticated API as the account owner:

- `GET /api/users/my-profile` returned full name, email, phone and account details
- subscription and billing endpoints returned the plan and saved payment methods
- usage history returned locations with timestamps

The last one matters most. Timestamped location history is a record of where someone lives,
when they are usually home, and when they are not. That is a physical safety exposure, not only
a data privacy one.

The session was also enough to delete the account. I tested that on a test account I controlled:
sending that session to `POST /api/users/delete` removed the account. That put the availability
impact inside the demonstrated chain rather than leaving it as an inference.

## Root cause

This came from three separate decisions that were each survivable alone and became sufficient
together.

**The backend trusted a claim the provider had explicitly marked as unverified.** The backend
read `email` and ignored `email_verified`. The provider had marked the address as unproven.

**It matched a federated identity to a local account by email address.** Email is an attribute,
not an identity. Any provider will put whatever address a user typed into a token, and a user
can control multiple addresses and change them. The claim to match on is the provider's subject
identifier, scoped to that provider, with an explicit account-linking step when a user wants to
attach a new login method to an existing account.

**The legacy provider was left enabled with public self-registration.** The other two mistakes
were in code written long before, and they were dormant for as long as real users occupied the
Firebase namespace. Switching the primary provider to Okta without closing Firebase sign-up
is what woke them up and pointed them at every customer using the email/password path.

## The fix

The changes that close this are:

- verify the token fully: signature, issuer, audience and expiry, and reject it when
  `email_verified` is false
- stop resolving accounts by email claim alone
- apply the same verification to both the Firebase and the Okta paths rather than only the one
  that was being actively developed
- disable public sign-up on the legacy provider, which removes the attacker's ability to mint
  tokens for arbitrary addresses
- tighten the forgot-password response so it no longer distinguishes registered from
  unregistered addresses

The API key is public by design and rotating it changes nothing. The server-side
`email_verified` and issuer checks are the control. I also reported the session design
separately: stateless HS256 JWTs carrying `userId` and `role`, valid for a long period, and not
invalidated by a password change or reset. That matters for containment because a session
obtained through this takeover would outlive the fix.

## Timeline

| Stage | What happened |
|-------|----------------|
| Discovery | Firebase fields in the app's social login contract and the Firebase Hosting config page |
| Validation | Token minted for an address I controlled, exchanged for a session on the real account |
| Strengthening pass | Confirmed standard sign-up creates no Firebase identity; checked the Google/Apple sign-up limit |
| Report | Sent with the chain and the controls |

## What I took from it

**Read the claims, not just the signature.** A valid signature tells you the provider issued
the token. It tells you nothing about whether the person holding it is who the token describes.
`email_verified` exists for exactly this, and it was in the payload.

**Email is not an identity.** It is an attribute an attacker can place in a token they minted
themselves. Match on the provider's subject claim, scoped to the provider, and link accounts
explicitly.

**Migrations are where the checks rot.** The flaw was not that Firebase was used. It was that
Firebase was half-removed. When two auth systems run side by side, test the older one.

**Dead configuration is a lead.** Firebase config in a bundle the production app no longer
used is what started this. Clients carry the history of a product.
