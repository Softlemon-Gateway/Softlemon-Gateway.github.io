# Changelog

Notable changes to the SoftLemon API and this documentation, newest first.

## 2026-12-04

- Card declines come back with a more specific code. Several issuer declines were answered as `ERR_CARD_DO_NOT_HONOR` although the issuer had given a reason. They are now answered as `ERR_CARD_INSUFFICIENT_FUNDS`, `ERR_CARD_FRAUD_SUSPECTED`, `ERR_NOT_PERMITTED_CARDHOLDER`, `ERR_INVALID_TRANSACTION`, `ERR_CARD_SECURITY_VIOLATION`, `ERR_CARD_NO_ACCOUNT`, `ERR_CARD_LIMIT_EXCEEDED` or `ERR_CARD_LOST_OR_STOLEN`, with the matching `message` and `status_reason`. `ERR_CARD_DO_NOT_HONOR` is still returned when the issuer gives no reason. No code is new and the HTTP status is still 400. If your integration treats `ERR_CARD_DO_NOT_HONOR` as the one code for a declined card, handle the other decline codes the same way. See [card and gateway declines](/api-basics/errors#card-and-gateway-declines).
- A lost card is reported as `ERR_CARD_LOST_OR_STOLEN`, it was `ERR_CARD_INSUFFICIENT_FUNDS` before. A failure on the acquirer's side that is not a decline of the card is reported as `ERR_GATEWAY_ERROR`, it could read `ERR_CARD_FRAUD_SUSPECTED` or `ERR_CARD_LIMIT_EXCEEDED` before.
- New reference: [decline reasons on the transaction](/api-basics/errors#decline-reasons-on-the-transaction) lists every `status_reason` value with its meaning and the error code that goes with it.
- Every transaction webhook event carries `status_reason`: why the transaction failed or was cancelled, as a code such as `card_do_not_honor`, `provider_error` or `session_expired`. It is `null` on every other status. See the [webhooks reference](/guides/webhooks#payload) and the [list of reasons](/api-basics/errors#decline-reasons-on-the-transaction).
- A payment the provider fails after the redirect is reported at once on every alternative payment method. You receive `transaction.failed` within seconds and the `reference` is free for a new attempt straight away. Before, some of these left the session open until it expired after 15 minutes and ended in `transaction.cancelled` with `session_expired`.
- New fields `status_reason`, `provider_failure_code` and `provider_failure_reason` on the payment session, and `provider_failure_code` and `provider_failure_reason` in the webhook events of alternative payments. `provider_failure_reason` is the provider's own wording, for display and support. New `status_reason` codes: `provider_error`, `provider_rejected` and `provider_declined`. See [Confirm the outcome](/guides/accept-an-alternative-payment#step-4-confirm-the-outcome).
- A payment session the provider refuses at create now stores a code in the transaction's `status_reason` (for example `provider_rejected`), where it stored the provider's sentence before. The sentence is kept on the session as `provider_failure_reason`.
- A refund sent too soon after the payment is now answered with HTTP 409 and the new `ERR_REFUND_TOO_EARLY` code instead of a generic `ERR_GATEWAY_ERROR`. Some acquirers do not accept a refund in the first minute after the payment. Nothing is created, the `Retry-After` header gives the number of seconds to wait and the same `Idempotency-Key` works on the retry. See the [refunds guide](/guides/refunds#good-to-know) and the [error catalogue](/api-basics/errors).

## 2026-12-03

- The 3D Secure challenge page can now be shown inside an iframe for merchants that have it switched on. It is off by default. SoftLemon switches it on per merchant account, for sandbox and production separately. With it off nothing changes: `challenge_url` has to be opened as a full page redirect, as before. This also corrects the entry of 2026-10-08: a framed challenge did not load because the gateway blocked its own challenge page from being framed, not because of the bank's page. See [Showing the challenge inside an iframe](/guides/accept-a-payment#showing-the-challenge-inside-an-iframe).

## 2026-11-05

- New opt-in webhook event `card_verification.completed`: a signed server side notification when a 3D Secure verification started with `POST /api/v1/3ds/verify` reaches a final status, after a challenge and also for frictionless and failed verifications, so your server can create the sale without depending on the browser redirect to `auth_url`. Subscribe by listing it in the endpoint's `events` (an explicit list replaces the default set). The payload's `data.card_verification` carries `public_id`, `status`, `auth_type`, `amount`, `currency`, `version`, `eci` and `acquirer_provider`, never authentication values. Delivery history rows gain `card_verification_id`. Existing payloads and the default subscription are unchanged. See the [event catalogue](/guides/webhooks#event-catalogue) and [accept a payment](/guides/accept-a-payment#step-2-handle-the-challenge-when-the-issuer-requires-one).

## 2026-10-08

- The [accept a payment guide](/guides/accept-a-payment#step-2-handle-the-challenge-when-the-issuer-requires-one) and the [SCA page](/api-basics/sca-and-psd2) now say that `challenge_url` must be opened as a full page redirect, never inside an iframe. Bank authentication pages do not complete inside a frame, so a framed challenge never returns the cardholder to your `auth_url`. Nothing changed in the API.

## 2026-09-17

- eps is available as a payment method on `POST /api/v1/payment-sessions`. Send `payment_method: eps` for customers in Austria paying in EUR, plus `customer.first_name` and `customer.last_name` so the eps page opens with the names filled in. The method has to be enabled for your account first. See [Supported methods](/guides/accept-an-alternative-payment#supported-methods).
- `GET /api/v1/payment-methods` lists eps with `supported_countries` `["AT"]` and `supported_currencies` `["EUR"]`, and reports `provider_not_offering` for a method your account's provider cannot process.

## 2026-09-07

- `card.exp_month` and `card.exp_year` now take the same formats on `POST /api/v1/3ds/verify` and `POST /api/v1/transactions`: an integer or a string, with or without a leading zero on the month. Before this, `/3ds/verify` refused `"01"` and `/transactions` refused `1`, so months January to September needed a different format per endpoint. See [conventions](/api-basics/conventions#card-expiry).

## 2026-08-19

- New `GET /api/v1/payment-methods` lists the alternative payment methods enabled for a merchant and, given `country` and `currency`, whether each one can be offered to that customer and why not (`country_not_supported`, `currency_not_supported`, `provider_not_offering`). Read-only and side-effect free. See [Ask before you show a method](/guides/accept-an-alternative-payment#ask-before-you-show-a-method).
- `POST /api/v1/payment-sessions` accepts an optional `customer.ip_address` (the customer's IP as seen by your server). It is forwarded to the provider as the customer's device IP; without it the provider sees the IP of the server calling the API. Card payments already accepted `customer.ip_address` and now forward it to the provider as well when `browser_data.ip_address` is absent. See [availability](/guides/accept-an-alternative-payment#availability).
- Payment sessions now check the method's country availability on `customer.country_code` before the provider is called and refuse unserved countries with the new `ERR_PAYMENT_METHOD_NOT_AVAILABLE_IN_COUNTRY` code. A provider that declines to open a checkout is reported as the new `ERR_PROVIDER_REJECTED` (HTTP 400, provider reason in `message`) instead of a generic `ERR_GATEWAY_ERROR` (502). Both codes are in the [error catalogue](/api-basics/errors).
- `POST /api/v1/3ds/verify` identifies a verification by `public_id` (`tds_...`). Store that value and send it as `card_verification_data.id`; the `card_verification_id` on the post-challenge redirect is the same `tds_...` string. The numeric `id` in the response is **deprecated** and will be removed on a date announced here; numeric ids stay accepted on input. See [Initiate Card Verification](/merchant/card-verification#initiate-card-verification).
- Published the [versioning and deprecation policy](/api-basics/conventions#deprecation): the API is additive within a version, clients must ignore unknown fields and treat ids as opaque strings, and removals follow a mark, announce, notice period, remove sequence.
- Guides now use the `tds_...` public id in every 3DS example.

## 2026-08-09

- Added `Idempotency-Key` support on capture, refund and void for safe retries. See [conventions](/api-basics/conventions).
- Added the `ERR_IDEMPOTENCY_CONFLICT` and `ERR_IDEMPOTENT_REQUEST_IN_PROGRESS` error codes to the [error catalogue](/api-basics/errors).
- Rate limit responses now include a `Retry-After` header and every response includes `X-RateLimit-Remaining`. See [rate limits](/api-basics/rate-limits).

## 2026-08-07

- Relaunched the documentation site with searchable references for both the Merchant and Partner APIs.
- Added the API basics section covering [conventions](/api-basics/conventions), [environments](/api-basics/environments), [error handling](/api-basics/errors), [rate limits](/api-basics/rate-limits), [SCA and PSD2](/api-basics/sca-and-psd2) and [support](/api-basics/support).
- Documented previously missing error responses in the API references.
