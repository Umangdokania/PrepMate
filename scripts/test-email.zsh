#!/bin/zsh
set -eu
cd -- "${0:A:h}/.."
read -r 'recipient?Email you used for Resend: '
read -rs 'secret?Paste the Resend key (hidden) and press Return: '
print
print -r -- "$secret" | node scripts/test-email.mjs "$recipient"
