#!/bin/zsh
set -eu
cd -- "${0:A:h}/.."
export PREPMATE_MAIL_PROVIDER="${1:-resend}"
if [[ "$PREPMATE_MAIL_PROVIDER" == brevo ]]; then
  read -r 'sender?Verified Brevo sender email: '
  if [[ "${2:-test}" == verified ]]; then
    recipient=""
  else
    read -r 'recipient?PrepMate login email for test reports (Enter for same address): '
    recipient="${recipient:-$sender}"
  fi
  if ! node --input-type=module -e 'import {z} from "zod"; process.exit(process.argv.slice(1).every(v=>z.email().safeParse(v).success)?0:1)' "$sender" "${recipient:-$sender}"; then
    print 'Check both email addresses and try again.'
    exit 1
  fi
  read -rs 'secret?Brevo API key (hidden): '
  print
  [[ -n "$secret" ]] || exit 1
  export BREVO_API_KEY="$secret"
  export PREPMATE_FROM="PrepMate <$sender>"
elif [[ "$PREPMATE_MAIL_PROVIDER" == resend ]]; then
read -r 'recipient?Email you use for both Resend and PrepMate: '
read -rs 'secret?Resend sending key (hidden): '
print
if [[ "$secret" != re_?* || "$recipient" != ?*@?*.?* ]]; then
  print 'Check your email address and Resend key.'
  exit 1
fi
export RESEND_API_KEY="$secret"
export PREPMATE_FROM='PrepMate <onboarding@resend.dev>'
else
  print 'Choose brevo or resend.'
  exit 1
fi
export PREPMATE_TEST_EMAIL="$recipient"
if [[ "$PREPMATE_MAIL_PROVIDER" == brevo && "${2:-test}" == verified ]]; then
  cutoff=".prepmate-mail-since"
  if [[ ! -e "$cutoff" ]]; then
    date -u +%Y-%m-%dT%H:%M:%SZ > "$cutoff"
  fi
  export PREPMATE_MAIL_SINCE="$(<"$cutoff")"
  [[ -n "$PREPMATE_MAIL_SINCE" ]] || exit 1
  print 'Brevo enabled for new events for all verified candidates.'
else
  print 'Private email mode for this server session only.'
fi
exec npm run compiler -- --extended
