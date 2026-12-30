# Sign-in credentials, alerts and email marketing

This explains how people sign in, how desloop reaches them by email and text, and how the admin sends news emails.

## 1. Credentials: username, phone, email

Every parent, teacher, school administrator and adult learner now has:

- a **username** (3 to 30 letters, numbers, dots, dashes or underscores, at least one letter; a few words such as `admin` are reserved)
- a **phone number**, stored in international form (`024 123 4567` becomes `+233241234567`)
- an **email address**

They can sign in with **any one** of the three plus the password. A phone number only works for sign-in after the number is confirmed by a text code, so nobody can lock another person out by typing their number at sign-up.

Children keep the username their parent made for them. Children have no phone or email on file and never receive alerts or marketing.

Accounts made before this change keep signing in with email. Adults can add a username and phone in **Settings → Contact and alerts**.

## 2. Phone confirmation

- A 6-digit code is texted at sign-up, and again whenever the number is changed.
- It lasts 10 minutes, allows 5 wrong tries, and can be re-sent once a minute.
- One confirmed number can belong to one account only.

## 3. Sign-in alerts

After each successful sign-in (including the two-step check) the person gets an email and a text: "New sign-in to your desloop account", with a link to Settings.

- To avoid noise, only one alert per 30 minutes is sent per channel.
- Each person can switch the email alert and the text alert off separately in Settings.
- Texts cost money (Arkesel credit). Emails cost nothing until Resend's free limit is passed.

## 4. Email marketing

- **Opt-in only.** News emails go to a registered user only if they ticked "Send me news and tips by email" in Settings. The box is off by default.
- **Waitlist** people are emailed unless they unsubscribed, were declined or archived, or are marked team or investor.
- Every marketing email ends with why they got it, a one-click **unsubscribe** link (`/unsubscribe`) and "desloop Academy by Destech Solutions, Ghana". The link is signed, so it cannot be guessed.
- Sign-in alerts and other account messages are not marketing and are not stopped by unsubscribing.

### Admin: Email campaigns (platform admin only)

In the staff area, **Email campaigns**:

1. Choose an **audience** (waitlist, waitlist parents / learners / schools, opted-in parents, adults, teachers, school administrators, or everyone opted in). The count is shown.
2. Write a subject and message. `{{name}}` is replaced by the person's first name.
3. **Preview**, then **Send me a test** (goes only to your own email, subject starts with `[TEST]`).
4. **Send**. A campaign can be sent once only, up to 5000 people. Each address gets it once even if the button is pressed twice.

Everything is written to the audit log.

## 5. Settings to add on Render (API service)

| Variable | Purpose |
|---|---|
| `RESEND_API_KEY`, `MAIL_FROM` | send email (verify your sending domain in Resend first) |
| `ARKESEL_API_KEY`, `ARKESEL_SENDER` | send text messages (sender name up to 11 characters, approved by Arkesel) |
| `WEB_URL` | the website address used in links inside emails |

Keep these only in Render's environment settings, never in Git.

## 6. Before you send real marketing

- Add a short section to the **privacy policy** saying you collect phone and email, send sign-in alerts and (with consent) news emails, and how to unsubscribe. Your Data Protection Commission registration should list these purposes.
- Send a test to yourself and check it is not in spam. A custom domain with SPF and DKIM set up in Resend matters a lot for delivery.
- Only email waitlist people who agreed to hear from you when they joined.
