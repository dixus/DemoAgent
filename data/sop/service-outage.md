# Service Outage SOP

## Outage Detection and Confirmation

A service outage is confirmed when two or more independent monitoring systems report the same service as unavailable, or when the error rate for a critical endpoint exceeds 5% over a 5-minute rolling window. A single monitoring alert is treated as a potential false positive until corroborated.

When the first outage report arrives from a customer, check the internal monitoring dashboard at monitor.internal before responding. If no alert is active, the issue may be isolated to the customer's environment (local network, browser, or regional ISP). Guide the customer through basic troubleshooting: clear browser cache, try a different network, attempt access from a mobile device.

If monitoring confirms a service degradation or outage, immediately post a status update to the public status page. The initial status page update should be posted within 5 minutes of confirmed detection. Use the template: "We are investigating reports of [service name] being unavailable. Our team is actively working to resolve the issue. We will provide an update within 30 minutes." Do not speculate on root cause in the initial update.

Notify the on-call engineering team via PagerDuty using the "Service Outage" incident template. Include the affected service name, the first customer report timestamp, monitoring alert timestamps, and the error rate observed. The on-call engineer must acknowledge the PagerDuty alert within 10 minutes.

## Escalation Procedure

Outage escalation is triggered based on duration and business impact. The escalation tiers are defined as follows:

**Tier 1 (0–15 minutes):** On-call engineer handles. Support agents acknowledge customer reports and direct users to the status page. No management notification required yet.

**Tier 2 (15–60 minutes):** Escalate to the Engineering Manager on call. Support lead is notified. Customer-facing status page updates every 15 minutes. Enterprise customers with SLA commitments must be contacted directly by phone or dedicated Slack channel within 30 minutes of confirmed outage start.

**Tier 3 (60+ minutes or data loss involved):** VP of Engineering and VP of Customer Success are notified. Executive brief prepared. All enterprise customers contacted directly. Legal team notified if data loss or data exposure is suspected. Post-incident review scheduled for within 48 hours of resolution.

During escalation, the support team is responsible for logging all customer contacts in the incident tracking system, tagging tickets with the outage incident ID, and ensuring no customer sends more than one follow-up without a response.

## Status Page Management

The public status page communicates current system health to all users. Support agents are responsible for keeping the status page accurate and timely during incidents. The status page has four states: Operational, Degraded Performance, Partial Outage, and Major Outage.

Update the status page immediately when the incident state changes. Do not wait for engineering confirmation to downgrade severity — if the error rate drops below 1% sustained over 10 minutes, update status to Degraded Performance. Update to Operational only when the error rate is below 0.1% sustained for 15 minutes and engineering confirms the root cause has been resolved.

Each status page update must include: the current status, the services affected, a brief non-technical description of the impact, and an estimated next update time. Never include internal system names, infrastructure details, or unconfirmed root cause analysis in public updates.

When the incident is resolved, post a final update confirming resolution and announcing a post-incident report. The post-incident report must be published within 5 business days and include a timeline, root cause analysis, customer impact summary, and steps taken to prevent recurrence.

## SLA Response Times and Remedies

Service Level Agreements (SLAs) define guaranteed uptime and response times for enterprise customers. Standard SLA commitments are 99.9% monthly uptime (approximately 43.8 minutes of downtime per month). Premium SLA commitments are 99.95% (21.9 minutes per month).

When an outage causes an SLA breach, the finance team must be notified to calculate applicable service credits. SLA credits are typically issued as a percentage of the monthly fee: 10% credit for downtime between 43.8 and 120 minutes; 25% credit for downtime between 120 and 240 minutes; 50% credit for downtime exceeding 240 minutes in a calendar month.

Support agents must document SLA-breach incidents with precise timestamps (outage start time, resolution time, total downtime) and submit an SLA breach report within 2 business days of resolution. The SLA breach report is reviewed by the Customer Success Manager assigned to the account before any credit is issued.

Enterprise customers may request SLA reports at any time. These can be generated from the admin panel under Reports → SLA. Reports cover any calendar month and include uptime percentage, incident list, and credits issued. Send the report as a PDF to the customer's primary contact and CC the Account Manager.
