---
title: "Broken Object-Level Authorization on a Card Setup Endpoint"
date: 2026-12-25 06:07:00 +0100
categories: [disclosures]
tags: [bug-bounty, authorization, idor, payments, stripe, responsible-disclosure]
permalink: /bola-card-setup-confirm/
icon: fa-credit-card
excerpt: "The confirm step of the card-add flow retrieved a Stripe SetupIntent by whatever id the client sent and branched on its state before checking ownership. A small disclosure attached to a payment-method write, with the card-theft path ruled out by code review."
published: true
---

Adding a payment card here is three steps. The backend creates a Stripe SetupIntent and
returns a client secret. The client confirms that intent with Stripe directly, using real card
details. Then the client calls the backend's confirm endpoint, which retrieves the SetupIntent
with the platform's own Stripe secret key, reads its payment method, and saves it as the
caller's card.

The defect is in that third step. The backend retrieved the intent by the id it was given and
branched on the intent's Stripe state before comparing the intent's customer with the
authenticated caller. When the state was not succeeded, the handler returned without reaching
the ownership comparison.

What I proved is a cross-account read of another user's SetupIntent state. That is small. I
reported it because of what the missing check is attached to, which is a payment-method write.

## The three poles

With four throwaway accounts of mine, all role 1 with no locations and `setAsPrimary` set to
`false`, the shape of the finding comes from three responses rather than one. Nothing was
attached to any account.

**Self.** Account A confirms its own intent, which is in a pre-payment state:

```
400, 197 bytes, "SetupIntent is not in succeeded state (current: requires_payment_method)"
```

**Fabricated.** Account A confirms an id I invented:

```
500, 146 bytes, "Internal Server Error"
```

**Cross-account.** Account A confirms account B's intent, different user, different Stripe
customer:

```
400, 197 bytes, identical to the self case
```

The same result held on two further pairs and in the reverse direction, so it is neither
account-specific nor directional.

**The fabricated id is the important row, not the cross-account 400.** A made-up id throws,
while a real id belonging to a stranger comes back carrying that stranger's state. So the
endpoint demonstrably resolved the object rather than returning a generic error for everything
it was handed. Without that pole, the 400s would be equally well explained by a handler that
rejects unfamiliar ids, and I would have had no way to tell the two apart.

A secure implementation answers with an ownership error for another customer's object. This one
answered with the same thing it says about your own.

## The codebase disagreeing with itself

Every neighbouring route in the same namespace enforces the ownership check that this one
reaches only after its state branch. I measured each of them.

- **Make-primary.** My own token with my own card id returns 200 and the card. A second
  account's token with that same real card id returns 422, byte-identical to what it returns
  for an id one character off and for a fabricated one. I ran the positive control in the same
  batch, so the route was demonstrably capable of succeeding when the caller owned the object.
  I picked that route deliberately because the card was already primary, so a success would
  have changed nothing.
- **Delete.** The second account sent the same real card id and got a not-found, byte-identical
  to the response for an id one character off. The card was still there afterwards.
- **List.** Ignores a supplied user id, email or fabricated identifier entirely and returns the
  caller's own cards from the token.

Between the first two, the identifier is proven real and resolvable by its owner and
unreachable by anyone else. So within one namespace: list is scoped from the token, two routes
resolve the object and then check the owner, and confirm resolves the object and answers on
state before checking the owner. The faulty order sits on the single route in the group that
ends with a payment method being saved.

## Not an authentication finding

With no authorization header the confirm endpoint returns 401. With a garbage bearer, the same
401, same byte count. Authentication works.

The report asked them not to collapse the two, because a fix aimed at authentication does not
touch this.

## The real-card test

The confirm handler saves the retrieved intent's payment method as the caller's card, so the
question that matters is whether a succeeded intent could be attached to another account. I ran
that test before writing the report, with a card on one of my own accounts. Account A submitted
account B's intent and got back `400`, `{"msg":"SetupIntent does not belong to this customer"}`,
and A's card list stayed empty. That showed the card-theft branch did not exist. The report I
sent afterwards did not include that result.

No personal data, no card number, no last four digits and no brand crossed in any request I
made, and the report says that.

## Vendor response, and where I was wrong

On the escalation, their code review reached a different conclusion, and they were right. The
ownership check I had inferred to be missing is present in the confirm path. It sits after the
state check, which is why my pre-payment test intents returned before ever reaching it.
SetupIntents are also created bound to the customer, so the cross-account card write is
rejected twice over, once by that comparison and once by Stripe's own cross-customer attach
constraint.

What I had actually found was an ordering bug that leaks state and existence, not a missing
check. Inferring a missing check from outside a function cannot reveal the order of statements
inside it.

## Remediation, as submitted

Retrieve the SetupIntent, compare its customer field against the Stripe customer on the
authenticated user, and return a generic 403 on mismatch, before any branch on the intent's
state. The order matters, because the state check running first is what leaks the state.

Alongside it: return the same generic error for wrong-state, not-found and not-yours, so the
endpoint stops distinguishing real identifiers from fabricated ones, and handle the unknown-id
path so a bad identifier returns a 4xx rather than an unhandled 500.

Check anywhere else a Stripe object id arrives from the client and is used to retrieve an object
with the platform's secret key. I only tested the confirm endpoint.
