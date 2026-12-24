---
order: 1
title: "Certified Web Exploitation Specialist"
code: "CWES"
issuer: "Hack The Box"
issued: "Dec 2026"
earned: "22 Dec 2026"
badge: "/images/certs/cwes-badge.png"
verify: "https://www.credly.com/badges/5ca35a93-6c4d-4863-9f66-374b8f7374e5/public_url"
verify_label: "Verify on Credly"
certificate: "/images/certs/cwes-certificate.jpg"
credential_id: "HTBCERT-02BF18B411"
description: "What the Hack The Box Certified Web Exploitation Specialist (HTB CWES) certification proves: hands-on web application penetration testing against a live target, finished with a professional report."

lede: >-
  A fully hands-on web application penetration test. I was given a set of externally facing
  applications, a letter of engagement and a scope, then had to find, exploit and chain the
  vulnerabilities myself, and write them up as a commercial-grade report of findings.

facts:
  - label: "Format"
    value: "Practical, multi-day exam against live web applications"
  - label: "Deliverable"
    value: "Commercial-grade web application penetration testing report"
  - label: "Unlocked by"
    value: "Completing HTB Academy's CWES job-role path"

domains:
  - title: "Recon and discovery"
    points:
      - "Map the attack surface: hosts, virtual hosts, services and technologies"
      - "Fuzz for hidden directories, files, parameters and API endpoints"
      - "Read client-side JavaScript, including obfuscated code, for endpoints and logic"
  - title: "Injection"
    points:
      - "SQL injection by hand and with SQLMap"
      - "OS command injection and filter bypasses"
      - "Cross-site scripting: stored, reflected and DOM-based"
      - "Server-side template injection, SSI and XSLT injection"
  - title: "Server-side and file attacks"
    points:
      - "Server-side request forgery into internal services"
      - "XML external entity injection"
      - "Local and remote file inclusion and directory traversal"
      - "File upload bypasses that lead to code execution"
  - title: "Authentication and access control"
    points:
      - "Broken authentication: enumeration, brute force, reset and 2FA flaws"
      - "Insecure direct object references and broken access control"
      - "HTTP verb tampering and session attacks"
  - title: "APIs and common applications"
    points:
      - "Testing REST and GraphQL APIs against the OWASP API Top 10"
      - "Fingerprinting and attacking CMS platforms such as WordPress"
  - title: "Reporting"
    points:
      - "Every finding with evidence, impact, reproduction steps and a severity rating"
      - "Remediation advice that developers can act on and managers can prioritise"

on_the_job:
  - "Run scoped web application and API penetration tests end to end"
  - "Chain low-severity issues into a real impact and prove it safely"
  - "Write findings that developers can reproduce and fix"
  - "Hunt in bug bounty programmes with a repeatable methodology"

tools: ["Burp Suite", "ffuf", "SQLMap", "Nmap", "WPScan"]
---
