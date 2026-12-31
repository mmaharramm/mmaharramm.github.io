---
title: "Missing Restriction on Repeated Authentication Attempts"
date: 2026-12-25 06:05:00 +0100
categories: [disclosures]
tags: [bug-bounty, rate-limiting, otp, brute-force, responsible-disclosure]
permalink: /unthrottled-authentication-endpoints/
icon: fa-stopwatch
excerpt: "Five authentication checkpoints took unlimited wrong guesses at machine speed with no lockout, challenge or backoff. The vendor’s answer was that limits exist, that I never reached them, and that their SOC saw the testing throughout."
published: true
---

This is the finding the vendor did not accept. I am publishing it with their answer attached.

I reported that the authentication API applied no rate limiting, account lockout, CAPTCHA or
progressive delay to repeated attempts, across five checkpoints. The most serious of them is a
pre-auth, session-returning passwordless login, which makes unlimited guessing against a short
code a route to account takeover.

**Reported as:** CWE-307, improper restriction of excessive authentication attempts

## What I tested

The paths came from the API route table recovered from the published Android app's HTTP
interface definitions. The gateway also gave a route-existence oracle before authentication: a
401 with 89 bytes and no correlation id meant the gateway had no route for that verb and path; a
401 with 157 bytes and a correlation id meant the service's own auth gate answered; any 2xx or
4xx with a correlation id meant the handler was reached unauthenticated. Each batch carried both
controls, a known route and an invented one, and an empty POST body to the login route returned
422 with a correlation id, proving the probe path reached handlers.

Five checkpoints, all answering from the application itself rather than only from the edge,
which is how I knew the missing control had to live in the application rather than in the WAF in
front of it:

- **Password login.** 30 wrong passwords, then the correct one. All 30 returned 422 "Your email
  or password was incorrect", flat latency of about 0.45 seconds, no 429, no rate limit header,
  no challenge. The correct password then returned 200 with a session immediately, which proves
  the account was never locked.
- **OTP login verification.** 25 wrong six-digit codes against one live challenge, then the
  correct one, which returned a full session. End to end on a throwaway account and a temporary
  number, in one unbroken recording inside the code's validity window.
- **OTP phone verification.** 15 rapid wrong codes behind a bearer token. All returned 400
  "Invalid code", no lockout, flat latency, session still valid afterwards.
- **An access code lookup.** 120 sequential out-of-range codes over about 83 seconds. All 200,
  no 429, latency flat at p50 0.63 seconds and p95 0.90 seconds.
- **The reset trigger.** 15 rapid requests, all served, no 429.

To rule out a limit that only engages at higher volume, I ran a bounded test of more than two
thousand consecutive wrong attempts at five concurrent connections, up to 100 requests per
connection, against the code verification path on my own account. No 429, no block, no lockout,
no latency backoff at any point. The endpoint returned the same "Invalid code" throughout. All
wrong codes, all on my own account. I stopped after that batch.

## The OTP path, and why it was the serious one

The passwordless login endpoint returns a full session for a correct six digit code, so the
keyspace is a million and the only thing standing between an attacker and a session is guess
count and the code's lifetime. I measured both.

The code was still valid about 127 seconds after issuance and had expired by roughly 746
seconds. The server distinguishes the two cases, returning "The code has expired" for an expired
code and "Invalid code" for a wrong one, so that is an observation rather than an estimate. A
correct code returned a 60-day session.

Codes were also not single use, and issuing a new one did not invalidate the old. Two codes
issued about thirty seconds apart to the same number were both accepted moments later, each
returning a full session. A correctly built OTP flow keeps one active code and invalidates the
previous one on re-issue. Because neither happened, an attacker can request many codes so that
each blind guess can match any outstanding code, roughly K in a million for K outstanding codes,
which multiplies the odds of a hit on top of the unlimited guess count.

I was also explicit about the one attacker cost I had not paid: actually winning the blind
guess inside the code's lifetime, which means something like half a million requests in a twelve
minute window on average. That is a sustained request rate their infrastructure may or may not
permit, and I did not test whether it does. I offered to run it in a coordinated window if they
wanted that cost quantified.

The access code checkpoint also had its own numbers. The code was five digits, 100,000 values,
and roughly four percent of values in a scattered sample matched something, so an attacker
expects a working value in about 25 attempts. It needed any account to look up, and registration
was open. If redeeming a guessed code gives access, which I inferred but did not run, the effect
is larger. The offline token endpoint that the code gates was tested in all four form and
version combinations and refused a non-entitled caller, so the missing control was at the code,
not behind it.

## Their answer

Their reply was: "We do have rate limits, I just don't think you hit them; we did get SOC
alarms." They also said these are endpoints from the legacy auth scheme they are retiring.

I cannot see their infrastructure or telemetry.

## What I would write differently

Two things.

**Absence of a visible control is not absence of a control.** What I demonstrated is that
nothing visible pushed back: no 429, no lockout, no challenge, no backoff, over more than two
thousand attempts. I wrote that there is no rate limiting. Those are not the same claim. A limit
above the volume I reached, or a detection-and-response control rather than a blocking one, fits
every observation I made.

**A control can act without telling the person who triggered it.** I wrote in the report that
there would be nothing to alert on. That was wrong in this case. They were watching throughout,
through a control that does not announce itself to the person triggering it. Detection without
a visible response cannot be distinguished from no control from outside.

The remaining part of the finding is narrower. Whatever limits exist were not triggered by two
thousand consecutive failures inside a short window, so the blocking threshold sits above that.
Whether it sits above the roughly half a million attempts a blind guess needs was not measured.
The code reissue behaviour also leaves several codes valid at once, which lowers the guess count
needed once an attacker requests many of them.

## Remediation, as submitted

For completeness, this is what I recommended before their reply:

- Per-account lockout with exponential backoff after a small number of consecutive failures,
  applied across every authentication checkpoint rather than patched per endpoint, with a
  recovery path that does not itself become a denial of service against the account owner.
- Per-IP and per-device limits on the whole auth and OTP route family, and on the access code
  lookup, rather than relying on the edge, which was not throttling these paths.
- A step-up challenge after N failures or on anomalous velocity, and alerting on failed-auth
  bursts and on low-and-slow spraying.
- For OTP specifically: bind attempts to the challenge, cap wrong guesses per code at three to
  five and then invalidate it and force a new code request, keep a single active code by
  invalidating earlier ones on re-issue, and keep the lifetime short.
- For the access code lookup: return a generic response whether or not a code matches, increase
  entropy to at least eight alphanumeric characters, make codes per-user and single-use or
  expiring rather than a static shared value, and alert on unusual guessing volume.
