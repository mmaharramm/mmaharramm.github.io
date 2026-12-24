---
title: "How I Passed HTB Certified Web Exploitation Specialist (CWES)"
date: 2026-12-24
categories: [certs]
tags: [certification, exam-guide, cwes]
cert: "CWES"          # links this guide to the CWES tile and certificate page
permalink: /how-i-passed-cwes/
excerpt: "My CWES exam experience: preparation, exam day, the report and what I'd do differently."
published: true       # set to true when the guide is ready to go live
---

<!-- Pictures: put them in /images/guides/cwes/ (strip metadata first), then:
     ![Short description](/images/guides/cwes/file-name.png) -->

<img width="1760" height="1244" alt="HTB CWES certificate" src="/images/certs/cwes-certificate.jpg" />


## Overview

CWES is a fully practical exam. You get a scope, a letter of engagement and a set of web applications, and you have to find the vulnerabilities, exploit them and then write it all up as a real penetration testing report.

Don't underestimate the report. Finding the bugs is only half of the work.

I would recommend this certification to anyone who wants to get into web application pentesting or bug bounty, and already has the basics of networking, Linux and HTTP down.

## Why I Took It

Web is where I spend most of my time outside work. I hunt on bug bounty programs, and I wanted a structured way to fill the gaps in my web testing instead of learning bug classes randomly from writeups.

The CWES path covers almost every bug class you will run into on a real target, and the exam forces you to chain them together like in a real engagement.

## My Background Going In

Before CWES, I already had three certifications:

- **eJPT** – Junior Penetration Tester by INE Security.
- **CJCA** – Certified Junior Cybersecurity Associate by Hack The Box.
- **CCFH** – CrowdStrike Certified Falcon Hunter.

So I was comfortable with enumeration, getting shells and writing a report. What I didn't have was depth in web, like knowing why a filter can be bypassed or how to turn a small bug into a big one.

## Preparation

I went through the whole CWES job-role path on HTB Academy, alongside my full-time job. I started taking notes in late April and finished the last module, Attacking Common Applications, in early December.

My recommendations:

- Take notes for **every** module, with screenshots of the steps as well as the commands.
- Turn your notes into cheatsheets, one per bug class or application. During the exam you won't have time to read long notes.
- Do the skills assessments without looking at your notes first. Then check what you missed.
- Make a checklist of the modules and mark what you actually understand, not what you have only read.

Before booking the exam I went back through all of my notes to look for gaps. I had cheatsheets for SQL injection, SSRF, XXE and the rest, but no clear step-by-step for enumerating a single target and nothing for the report. So I built both before starting.

**Enumerate more!** Most of the exam is finding where the bugs are. If your enumeration is weak, you will never reach the part where you exploit them. Fuzz for virtual hosts, directories, files and parameters, and fingerprint everything before you attack.

One small tip that saved me some time: when you fuzz as a logged-in user, pass your session cookie to ffuf, otherwise you are just fuzzing the login page.

```sh
ffuf -w wordlist.txt -u http://target/FUZZ -b "PHPSESSID=<your session>"
```

Also, **remove every variation of "logout"** (logout, log-out, signout, sign-out and similar) from your wordlists before fuzzing as a logged-in user. Otherwise the fuzzer hits the logout endpoint, your session dies, and the rest of the run returns nothing. You will never know why you are not finding anything.

### Resources, Labs & Practice

The HTB Academy path is the main resource, and it is enough for the exam if you really go through it. Here are the modules I would pay the most attention to:

- Using Web Proxies – Burp will be open the whole time, get comfortable with it. Install the **Turbo Intruder** extension too. Intruder in Burp Community is heavily throttled, and Turbo Intruder makes fuzzing and brute-forcing inside Burp much faster.
- Web Fuzzing and Information Gathering – **Very important!** This is where the exam starts.
- SQL Injection Fundamentals and SQLMap Essentials.
- Server-side Attacks – SSRF, SSTI, SSI and XSLT.
- File Inclusion and File Upload Attacks.
- Broken Authentication and Web Attacks (IDOR, XXE, verb tampering).
- Attacking Common Applications – **Extremely important!** Know how to enumerate and attack common CMS platforms and the apps that usually sit next to them.
- API Attacks and Attacking GraphQL.

On top of the path I used:

- **PortSwigger Web Security Academy** for extra labs on the topics I felt weak in.

## Exam Day

Keep the letter of engagement open next to your notes. The in-scope finding types are basically a checklist of what to look for in every app, and the out-of-scope list tells you what not to waste time on, like self-XSS or scanner output you haven't verified.

My approach was simple:

- Enumerate everything first and write it down.
- Go application by application, don't jump around.
- Take a screenshot of **every** step, even the ones that look useless at the moment. You will need them for the report.
- Write down the exact request and the exact output for every finding while you are still doing it.

If you get stuck on one application, move on to another one and come back later. Very often something you find in one app helps you with another.

## The Report

This is where a lot of people lose points, so I want to spend a bit more time on it.

I wrote my report in **SysReptor**, which has the HTB report designs built in, and then moved it into HTB's Word template. Whatever tool you use, here's what I learned:

- **Show how every finding was discovered**, not only how it was exploited. The reader needs to follow you from the first request to the impact.
- **Include the full output** of your tools. Don't cut the important part out of an sqlmap dump or a scan.
- **Keep the scan findings you didn't exploit.** Outdated plugins and vulnerable components still need to be fixed by the client, even if you didn't use them.
- **Write for the client, not for the examiner.** No comments about the lab, just findings, impact and remediation like a real engagement.
- Every finding needs evidence, a severity with a reason behind it and a fix that a developer can actually apply.

Give yourself enough time for it. Mine ended up at more than 100 pages.

## Was It Worth It?

Yes. If you are into web pentesting or bug bounty, this is one of the best practical certifications you can do for the price. You come out of it with a methodology you can apply directly to real targets, and a report you could show to a client.

If you are just starting out, don't jump straight into it. Do **CJCA** or the basic HTB Academy modules first, then come back to CWES.

---

[View my CWES certificate](/certifications/cwes/)
