# Login Issues SOP

## Password Reset

When a user cannot log in due to a forgotten password, guide them through the password reset process. The user should navigate to the login page and click "Forgot Password". An email will be sent to the registered address containing a password reset link valid for 24 hours.

If the user does not receive the password reset email, check whether the email address is registered in the system. Verify the spam or junk folder. Resend the reset email if necessary. If the user has lost access to the registered email address, escalate to the identity verification team for manual identity verification before allowing an email address change.

Common issues with password reset include expired links (valid for 24 hours only), incorrect email entry, and rate limiting (maximum 5 reset requests per hour per account). If the user is locked out after too many failed reset attempts, the account lock must be lifted by a support agent before a new reset can be issued.

## Two-Factor Authentication (2FA) Problems

Two-factor authentication (2FA) adds a second layer of security. Users may experience issues with 2FA when switching devices, when their authenticator app loses sync, or when they no longer have access to the phone number used for SMS-based two-factor verification.

If a user reports that their 2FA code is not accepted, first ask whether they are using an authenticator app (such as Google Authenticator or Authy) or SMS. For authenticator apps, confirm the device time is synchronized — BM25 drift in device clock causes invalid codes. Advise the user to enable automatic time sync on their device.

For SMS-based two-factor authentication, verify the phone number on file. If the user has changed their number, they must first authenticate via backup codes. Backup codes are generated at setup and stored securely by the user. If the user has neither their device nor backup codes, escalate to Tier 2 for manual identity verification.

To disable 2FA for a locked user account, a support agent must verify identity through at least two independent factors (government ID or prior transaction history). Document the verification in the ticket and require the user to re-enroll 2FA within 48 hours.

## SSO (Single Sign-On) Problems

SSO issues arise when users attempt to log in via their company's identity provider (IdP) and encounter errors such as "SAML assertion failed", "session expired", or "user not provisioned". These problems are typically configuration issues on the company IdP side.

For SSO configuration problems, obtain the error code displayed to the user and check the SSO audit log in the admin panel under Settings → SSO → Audit Log. Common SSO error codes include:

- **SAML_INVALID_SIGNATURE**: Certificate mismatch — the IdP certificate needs to be re-uploaded in the SSO settings panel.
- **USER_NOT_PROVISIONED**: The user's email does not exist in the application. Ask the admin to provision the account manually or enable JIT (just-in-time) provisioning.
- **SESSION_EXPIRED**: The SSO session token has expired. The user should close all browser tabs and re-initiate SSO from the IdP portal.

If the company's IdP is down, users may log in using their direct email and password if a password has been set. If no password is set (SSO-only accounts), issue a temporary password reset link and advise the user to set a local password as backup.

## Locked Accounts

Accounts are automatically locked after 10 consecutive failed login attempts within a 30-minute window. Locked accounts display the message "Account temporarily locked" on the login page. The lock expires automatically after 30 minutes, or a support agent can lift it immediately.

To lift an account lock, verify the user's identity by confirming at least two of the following: registered email address, phone number on file, last successful login date, or billing address. Record the verification in the support ticket.

If an account has been locked due to suspected unauthorized access (triggered by anomaly detection), the lock escalation flag is set and the account cannot be unlocked without a security review. In this case, create a security incident ticket and route it to the Security team. Notify the user via their secondary email if available, or via phone.

Repeated locking of the same account (more than 3 locks in 7 days) should be flagged for fraud review. The support agent must add the "fraud-review" tag to the ticket and escalate to the Trust and Safety team.
