# How payout and tax details are collected

> **DRAFT FOR LAWYER AND ACCOUNTANT REVIEW.** This describes what the software does today and what you still have to decide. Ghana tax rules (GRA, withholding tax, VAT, and rules for non-residents) change, so a tax adviser must confirm every point marked [confirm].

## Who is asked
Anyone who will **receive money from desloop**: people paid referral commission (Earn by sharing), and adults who sell paid items on the marketplace. People who only pay for a plan are not asked.

## When
Before the first payout or the first **paid** listing. This is on by default (`REQUIRE_PAYEE_PROFILE=true`). Without a profile: the admin cannot mark a commission as paid (409), and a seller cannot publish a paid listing (400). Free listings do not need it.

## What is collected (Settings → Payee)
1. **Legal name** (as on your ID or bank account).
2. **Country** and whether you are **tax resident** in Ghana or not.
3. **Tax ID** (Ghana Card number / TIN) or a **reason** you do not have one. [confirm which identifier GRA requires for each payee type]
4. **Payout method:** mobile money (provider and number), bank (bank and account number), or **Paystack** (bank details stay with Paystack and we hold tax details only).
5. A **declaration** that the details are true and the person is 18+.

## How it is protected
- Tax ID and account number are **encrypted** (AES-256-GCM) with `DATA_ENCRYPTION_KEY`. **Set this key to a long random value and back it up**. If it is lost, the encrypted details cannot be read. If it changes, existing values stop decrypting.
- Only the last 4 characters are shown back to the owner.
- Only a platform admin can reveal full details, to make a payment. **Every reveal is written to the audit log** (`payee.revealed`).
- Details are removed when the account is deleted, except the payment records the law makes us keep.

## What you must decide with your accountant [confirm]
- Whether and how much **withholding tax** applies to commissions and seller payouts, and who files it.
- Whether the marketplace fee attracts **VAT**.
- How to treat **non-resident** payees.
- Whether you need to issue **payment statements or invoices**, and the retention time (proposed 10 years).
- The minimum payout (`REFERRAL_MIN_PAYOUT_MINOR`, now GHS 50) and the commission rate (`REFERRAL_PERCENT`, default 10 while the plan documents mention 20) and marketplace fee (`MARKET_FEE_PERCENT`, default 10 while the plan documents mention 15). **You choose these.**
- Whether payouts will use Paystack transfers (the app today records payments made by you; it does not move money to referrers).

## Payout routine (today)
1. Admin opens the Review queue and sees who is owed and over the minimum.
2. Admin reveals the payee's details (logged) and pays by mobile money, bank or Paystack.
3. Admin presses **I paid this**, which records the payment.
4. Keep a monthly record for your accountant.
