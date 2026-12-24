---
title: "How I Passed HTB Certified Junior Cybersecurity Associate (CJCA)"
date: 2026-12-24
categories: [certs]
tags: [certification, exam-guide, cjca]
cert: "CJCA"          # links this guide to the CJCA tile and certificate page
permalink: /how-i-passed-cjca/
excerpt: "My CJCA exam experience: preparation, exam day and what I'd do differently."
published: true       # set to true when the guide is ready to go live
---

<!-- Pictures: put them in /images/guides/cjca/ (strip metadata first), then:
     ![Short description](/images/guides/cjca/file-name.png) -->

## Overview

Don't let the word "junior" fool you. CJCA is a fully hands-on exam that tests both sides of the job: first you attack a corporate network, then you sit on the other side and work the SIEM alerts that the same kind of attack produces. At the end you write it all up in a professional report.

I would recommend this certification to anyone who wants to start in cybersecurity and doesn't want to pick between red and blue yet. It's also a great one if you already work in a SOC and want to understand what the alerts you close every day actually mean.

## Why I Took It

I already had eJPT, which gave me the offensive basics, but my job was on the defensive side. I wanted a certification that connects the two, where I attack something and then have to detect and explain the same activity from the logs.

CJCA was exactly that. It's also from Hack The Box, which means the exam is built on real labs, not on memorizing answers.

## My Background Going In

Before this exam I had:

- **eJPT** – Junior Penetration Tester by INE Security.
- A fresh start in a SOC, where I had just begun triaging alerts and doing investigations.

So I had seen a bit of both sides, but never in one engagement. That's what made this exam interesting.

## Preparation

You have to complete the Junior Cybersecurity Analyst job-role path on HTB Academy before you can start the exam. Take the path seriously, it is the real preparation.

My recommendations:

- Take notes for every module, including the commands **and** what they showed you.
- Build small cheatsheets as you go: enumeration, shells, privilege escalation, and the log sources you would check for each attack.
- Do the skills assessments without looking at the solutions.
- For every attack you learn, ask yourself: what would this look like in the logs? That question is half of the exam.

If you feel weak in one of the two sides, spend extra time there. Most people come in strong on either offense or defense, rarely both.

### Resources, Labs & Practice

The HTB Academy path is the main resource. These are the modules I would focus on:

- [Windows Fundamentals by HTB](https://academy.hackthebox.com/app/module/49)
- [Linux Fundamentals by HTB](https://academy.hackthebox.com/app/module/18)
- [Windows Command Line by HTB](https://academy.hackthebox.com/app/module/167) – **Very important!**
- [Intro to Penetration Testing by HTB](https://academy.hackthebox.com/app/module/295)
- [Incident Handling Process by HTB](https://academy.hackthebox.com/app/module/148)
- [Windows Event Logs by HTB](https://academy.hackthebox.com/app/module/216) – **Extremely important!**
- [Security Monitoring & SIEM by HTB](https://academy.hackthebox.com/app/module/211)

On top of that, do a couple of easy Linux and Windows machines on HTB to practice the full flow, from the first scan to root, without a walkthrough.

## Exam Day

The exam runs over several days in an isolated lab, so you don't have to rush. Use that time well.

- Read the letter of engagement before anything else. It tells you what is in scope and what the client wants from each phase.
- In the offensive phase, enumerate everything first and write down every host, service and credential you find.
- Take a screenshot of every step. You will need them in the report, and some of them will help you in the defensive phase too.
- In the defensive phase, don't just say if an alert is a true or false positive. Explain **why**, with evidence from the logs.

Having attacked the network yourself makes the second phase much easier, because you already know what to look for.

## Was It Worth It?

Yes. For the price, this is one of the best ways to get real hands-on experience on both sides of security. You come out of it with a methodology for attacking, a methodology for investigating and a report you can show to people.

That's why I keep recommending it, together with **CDSA**, to people who have to pay for their certifications themselves. It gives you much more than a multiple-choice exam.

---

[View my CJCA certificate](/certifications/cjca/)
