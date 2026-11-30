# DEV account recovery and optional email-link sign-in

Players & Records now has a separate **Forgot your password or username?**
flow. An account's email is its sign-in name, not its player display name.
A reset does not require the old password and does not claim whether an
address belongs to an account. Google users should use the same Google
account rather than create a new one. Neither the reset UI nor the
passwordless option edits, copies, merges or relabels player records.

The optional Firebase one-time email sign-in link is wired but disabled by
default. Leave the switch off until the isolated DEV Firebase project's
approved owner has verified the Email link provider and the authorized
hosting domain for `/dev/accounts/`. This is an email link, not an SMS or
numeric OTP; no phone number or new mail service is needed for this choice.
The client requires the receiving address again; it does not embed the
address in the continuation URL, retain it locally, or accept it from URL
query parameters. The app does not sign an already signed-in player into
another identity when a link is opened.

Before release, run the verification below using an emulator or project
and disposable test addresses owned by the testing team. Do not request
reset or sign-in email for a real customer as an incidental test.

1. Verify Email/Password, email-link behavior, allowed web domain and
   email-enumeration protection in isolated DEV. Confirm the resulting URL
   arrives at `/dev/accounts/` and returns to the same app origin.
2. Create a synthetic verified password account and a separate synthetic
   Google account. Save test profile and stats under their original UIDs.
   Test the original methods, password reset, and each approved passwordless
   case. Confirm the UID and exact records remain intact after sign-in,
   across fresh browser contexts and after sign-out/sign-in. No profile or
   history should be moved based on a typed email.
3. Decide if Firebase's default email-link new-account behavior is acceptable
   before activating this option. Firebase may create an account for a new
   email and removes previous unverified sign-in methods on successful email
   link sign-in. If those behaviors are not acceptable, leave the option off
   until a separately reviewed project-owned flow exists. Check that the
   existing DEV record allowlist still holds. Do not change data rules to
   make a test pass.
4. Test expired/reused links, wrong receiving address, cross-device links,
   no account swap when already signed in, correct shared-device persistence
   and removal of the redeemed URL parameters. With missing provider config
   keep recovery and existing sign-in methods usable.
5. Bump only the DEV service-worker asset version as part of integration and
   retest the public-facing DEV entry point in desktop mouse and mobile
   portrait browsers. No production setting follows from DEV validation.

[Firebase email-link docs](https://firebase.google.com/docs/auth/web/email-link-auth)
