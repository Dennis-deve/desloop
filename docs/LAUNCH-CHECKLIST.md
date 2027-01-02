# Launch checklist

What the software does not do for you. Tick each before you switch the matching branch on for real people.

For the order to do things in, use `docs/LAUNCH-DAY.md`.

## Everyone
- [ ] Register with the Ghana Data Protection Commission.
- [x] Privacy policy and terms of use are approved and published at `/privacy` and `/terms`. Set `NEXT_PUBLIC_LEGAL_EMAIL`, `NEXT_PUBLIC_LEGAL_REGISTRATION` and `NEXT_PUBLIC_LEGAL_DPC_NUMBER` so they show on the pages.
- [ ] Production secrets set (`JWT_SECRET`, database URL, Paystack live keys).
- [ ] Backups: add the `DATABASE_URL` and `BACKUP_PASSPHRASE` GitHub secrets, run the backup workflow once, and keep the passphrase outside GitHub (`docs/BACKUP-AND-RESTORE.md`). Practise one restore before launch.
- [ ] Privacy policy (`docs/legal/PRIVACY-POLICY.md` and /privacy) reviewed by you or a lawyer after the January 2027 update.
- [ ] A person has reviewed the self-harm and contact word lists for the languages your users speak.
- [ ] Run the stack on real infrastructure. Docker, Caddy, Kubernetes, Railway and Netlify configs have not been run by me.

## Social (children and teens)
- [ ] Child-safeguarding adviser has reviewed `/safety`, `/community-rules` and the app.
- [ ] Safeguarding lead named and a written response plan (`docs/MODERATOR-GUIDE.md`).
- [ ] Moderators trained, with a published response time.
- [ ] Start with a small pilot: switch Social on, then switch it on only for a few families who ask. Parents choose per child.

## Marketplace
- [ ] Paystack live account with subaccounts and split payments enabled and tested with a real small sale.
- [ ] Seller identity check method decided.
- [ ] Tax advice (VAT or levies on platform fees and sales).
- [ ] Refund and dispute policy.

## Ventures
- [ ] Legal advice that mentoring introductions are not regulated investment activity where you operate.
- [ ] Mentor vetting method.

## Earn by sharing
- [x] `/referral-terms` approved.
- [ ] Payout method and tax information handling decided.
- [ ] Fraud routine.

## Money
- [ ] Set `BILLING_PLANS` with real prices (none are invented here). Test one real payment end to end.
