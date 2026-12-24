---
title: "How I Passed INE Security Junior Penetration Tester (eJPT)"
date: 2026-12-24
categories: [certs]
tags: [certification, exam-guide, ejpt]
cert: "eJPT"          # links this guide to the eJPT tile and certificate page
permalink: /how-i-passed-ejpt/
excerpt: "My eJPT exam experience: preparation, exam day and what I'd do differently."
published: true       # set to true when the guide is ready to go live
---

<!-- Pictures: put them in /images/guides/ejpt/ (strip metadata first), then:
     ![Short description](/images/guides/ejpt/file-name.png) -->

<img width="1287" height="994" alt="INE eJPT certificate" src="/images/certs/ejpt-certificate.jpg" />


## Overview

eJPT was my first certification, and I think it's a really good first step into penetration testing. The exam is practical: you get access to a lab network, and every answer has to come from the lab itself. You find the hosts, enumerate them, exploit them, pivot to the next network and pull out the data the questions ask for.

There's no report, which makes it lighter than the HTB exams, but you still can't pass it without actually doing the work.

I would recommend it to anyone who knows the basics of networking and Linux and wants to prove they can do a full attack flow on their own.

## Why I Took It

I wanted to get into cybersecurity, and I wanted to start with something practical instead of a theory-only exam. I wanted to learn how attackers actually work, from the first scan to getting a shell and moving deeper into a network.

eJPT was a good fit for that. It's entry-level, but it's hands-on.

## My Background Going In

I didn't have any certifications before this one. What I had was:

- Basic networking knowledge.
- Basic Linux and Windows command line.
- A lot of curiosity and time spent on labs.

If you are in a similar position, don't worry. The course behind the exam starts from the basics.

## Preparation

The main resource is INE's Penetration Testing Student learning path, which is made for this exam. Go through it fully and do every lab, the videos alone won't be enough.

INE's own course is good, but I also went through the **HTB Academy CPTS path**, and honestly it was more than enough. It goes way beyond what this exam asks for, so if you have access to it, the eJPT will feel much easier.

My recommendations:

- Take notes for every section, with the commands **and** what they returned.
- Build a simple cheatsheet: host discovery, port scanning, service enumeration, common exploits, password attacks and pivoting.
- Get comfortable with **Metasploit**. You don't need to be an expert, but you need to move fast with it.
- Practice pivoting until it feels like second nature. Routing through a compromised host is the part that confuses most people.
- Learn the basics of web testing too, like directory brute-forcing, login brute-forcing and spotting a vulnerable CMS.
- **Know how to use WPScan with its flags!** Enumerating users, plugins and themes (`--enumerate u,vp,vt`) and brute-forcing a login (`-U users.txt -P passwords.txt`) should be something you can do without looking it up.

**Enumerate more!** Most of the questions are answered by good enumeration, not by fancy exploits. If you scan properly and read the output carefully, half of the exam is already done.

### Resources, Labs & Practice

- **INE Penetration Testing Student path** – the official course, enough for the exam if you do all the labs.
- **HTB Academy CPTS path** – much more than the exam needs, and the reason the exam felt comfortable for me.
- **Easy machines on Hack The Box or TryHackMe** – do a few without walkthroughs, from the first scan to root.
- The basic Linux and Windows modules on HTB Academy if you need to fill gaps in the command line.

## Exam Day

The exam gives you plenty of time, so don't rush.

- Read all the questions first. They tell you what to look for and give you hints about the network.
- Start with host discovery and a full port scan of every host, and write everything down.
- Keep notes of every credential, hash and interesting file you find. Something from one host is often the key to another one.
- If you are stuck on a question, move on and come back later. You don't need 100% to pass.

Don't overthink it. If you went through the course and did the labs, you have everything you need.

## Was It Worth It?

As a first certification, yes. It gave me a methodology I still use today, and it made the next steps, like CJCA, much easier.

It won't open doors on its own the way more advanced certifications do, but that's not its job. Its job is to get you started, and it does that well.

After eJPT, I would recommend moving to Hack The Box Academy and doing **CJCA**. That exam adds the defensive side and a professional report, which is a big step up.

---

[View my eJPT certificate](/certifications/ejpt/)
