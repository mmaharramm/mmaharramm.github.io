---
title: "A Password Reset Token Preserved in a Public Web Archive"
date: 2026-12-25 06:10:00 +0100
categories: [disclosures]
tags: [bug-bounty, information-disclosure, authentication, responsible-disclosure]
permalink: /reset-token-in-public-web-archive/
icon: fa-box-archive
excerpt: "The console delivered reset tokens in the query string and excluded nothing from crawling. A real user's token had already been captured and permanently indexed. Closed as a false positive, for a reason I accept."
published: true
---

This one was closed as a false positive. I am publishing it for the reasoning on both sides.

The admin console delivered its password reset token as a query string parameter. The console
origin excluded nothing from crawling: its robots.txt was 57 bytes consisting of a comment, a
wildcard user-agent line, and no disallow directive at all.

I found the capture through the Internet Archive's CDX index, querying the console host's URLs
and filtering on `reset-password`. The same query returned 21 other URLs for that host, so the
index does cover it. The search was bounded at one: eight hosts, 17 credential-shaped parameter
names and five domain-wide terms returned this single capture.

A public web archive held a capture of that reset URL, taken long before I looked and still
served, carrying a real 32-hex token.

## What I did not do

The token was not mine. I never generated it and it did not come from any account I control. A
crawler followed a real user's reset link and the archive kept it.

Checking whether it still worked would have meant acting against an account I do not own, so I
did not test it. Nothing in the report assumes it was live. Given the date, it is probably long
expired. They can check that from their side; I could not check it from outside without
touching the account.

The evidence stops one step below a live-token claim. The report does not claim the token was
still valid.

## Why the mechanism still matters

The mechanism was current rather than historical, and I checked that.

I pulled the deployed console bundle, built two days before I looked, and the reset form still
read its token straight off the query string with
`new URLSearchParams(window.location.search).get("token")` in the component's mount handler.
That was the only read of a token parameter anywhere in the bundle. The robots.txt was
unchanged.

So the channel that put a real token into a permanent public index was the same channel that
was still open. The archive capture is evidence, not the vulnerability: it shows the channel
captured a real user's token.

Three things had to be true at once, and I measured each separately: the token is in the query
string rather than a POST body or a URL fragment, the page carrying it is not excluded from
crawling, and a real one has demonstrably ended up in a permanent public index. Change any one
and this does not happen.

A query string is also the part of a URL that leaks most widely. I checked the channels I could
from outside. The console loads no analytics, RUM, session-replay or support-widget SDK, so
there is no analytics pipeline on this page. Current browsers strip the query string from
cross-origin `Referer` headers, so third-party resources do not receive the token; same-origin
requests carry the full URL in `Referer` and reach the CDN's logs. The page sets no
`Referrer-Policy`, no CSP and no `<meta name="referrer">`. Corporate proxy logs can hold the
full URL, though I could not test that. Shared browser history keeps it. A crawler is the
capture route I could show them.

## The unproved case

What I demonstrated was one real user's reset token publicly and permanently readable. I did
not demonstrate a token captured while still inside its validity window, where a reset grants
full control of that console account. The difference between the two cases is their token
lifetime, which is a value they have and I do not.

## Vendor response

Closed as a false positive, on the grounds that the tokens are single use: the page loads with
the token but cannot actually reset a password more than once.

If the token is burned on first use, then a token sitting in an old archive capture is inert,
and the capture is an artifact rather than an exposure.

Single use handles the archive case because the legitimate user almost certainly completed
their reset. It does not handle the case where the capture happens before the user clicks,
which is the window a proxy log can also sit inside. And expiring tokens on a short clock,
which they may well already do, is what caps every capture channel at once rather than just
this one.

## Remediation, as submitted

In the order I would do it:

- **Stop putting the token in the query string.** Carry it in the URL fragment instead, which
  browsers do not send to servers, proxies or crawlers, and read `window.location.hash`. That
  is close to a one-line change in the component.
- **Expire reset tokens on first use and on a short clock**, which caps every capture channel
  including the ones I cannot show you.
- Add a disallow for the reset path and request removal of the archived snapshot. Both are
  mitigation rather than fix, since neither touches proxy logs or referer leakage.
- Invalidate the specific archived token if it has not already lapsed, and consider whether
  the account holder should be told.
