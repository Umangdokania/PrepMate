# PrepMate email setup

Open docs/emails/preview.html to see sample messages. Run `npm run build && node scripts/email-preview.mjs` after changing apps/api/mail.ts.

## Sign-in and recovery

Open [Supabase Auth email templates](https://supabase.com/dashboard/project/_/auth/templates). Save your existing HTML before replacing it. Copy the full HTML from each file into the corresponding template and save each one.

| Template | Subject | Body |
|---|---|---|
| Confirm signup | Confirm your PrepMate email | [confirm.html](emails/confirm.html) |
| Magic link | Your PrepMate sign-in link | [magic.html](emails/magic.html) |
| Reset password | Reset your PrepMate password | [reset.html](emails/reset.html) |

Keep the ConfirmationURL placeholder. Leave the existing working callback URL in place. Request one fresh link for each test and open it in the same browser. Keep click tracking disabled for these links.

## Welcome and reports

Resend remains the default. To test Brevo, verify a sender in Brevo and choose a verified PrepMate account for receiving reports. Stop the existing local server, start Docker Desktop and run `zsh scripts/private-mail.zsh brevo`. Enter the verified sender, then the PrepMate login email (press Enter if identical), then the Brevo API key privately. Only the selected PrepMate account can receive app mail in this mode. Complete a quiz and check delivery. Restart with `zsh scripts/private-mail.zsh` to return to private Resend testing.

For persistent Brevo configuration set `PREPMATE_MAIL_PROVIDER=brevo`, `BREVO_API_KEY`, `PREPMATE_FROM` (verified sender email) and `APP_ORIGIN` on the server. Keep `PREPMATE_TEST_EMAIL` set until ready for general delivery. No automatic provider switching occurs. Supabase authentication templates require separate SMTP configuration with the Brevo SMTP login and SMTP key.

### Resend

Create a [Resend sending key](https://resend.com/api-keys) and [verify your sending domain](https://resend.com/domains). Set the following in the server's private .env file. Replace the examples. Never put a key in frontend code or chat.

```dotenv
RESEND_API_KEY=re_replace_me
PREPMATE_FROM="PrepMate <hello@yourdomain.com>"
```

Keep APP_ORIGIN set to the app address. Localhost report links work only on the computer running PrepMate. Use the public HTTPS app address after deployment. Restart the server once after configuring. Verify with a fresh confirmed account, one completed interview and one lesson quiz. Check the Resend delivery log and inbox.

Without the selected provider key, sender and app origin no app emails are queued. A welcome message is queued on first verified email account creation, including social sign-in. Local unverified accounts and phone-only accounts are excluded. Each completed interview or quick quiz and each lesson quiz attempt gets one summary. Retries use the same delivery key. On repeated failure inspect the server log and candidate_mail rows with attempts >= 6. Delivery attempts stop after 23 hours.

Report emails select an excerpt from the candidate's score and previous comparable practice. Interviews match by account, role, category, difficulty, mode and rubric. Lesson quizzes compare attempts on the same lesson. English reflections are original coaching, not literal translations.

Bhagavad Gita excerpts: [2.40](https://www.holy-bhagavad-gita.org/chapter/2/verse/40/), [2.47](https://www.holy-bhagavad-gita.org/chapter/2/verse/47/), [2.48](https://www.holy-bhagavad-gita.org/chapter/2/verse/48/), [2.50](https://www.holy-bhagavad-gita.org/chapter/2/verse/50/), [4.34](https://www.holy-bhagavad-gita.org/chapter/4/verse/34/), [4.38](https://www.holy-bhagavad-gita.org/chapter/4/verse/38/), [6.5](https://www.holy-bhagavad-gita.org/chapter/6/verse/5/).
