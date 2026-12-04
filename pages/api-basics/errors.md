# Error Handling

Every SoftLemon API error uses the same response envelope and carries a stable machine-readable `code`. Build your integration on `code`. The `message` field is human-readable and its wording can change without notice.

```json
{
  "success": false,
  "message": "A transaction with this reference already exists",
  "code": "ERR_DUPLICATE",
  "data": {
    "transaction_id": 12345
  }
}
```

Validation failures also include an `errors` object with per-field messages:

```json
{
  "success": false,
  "message": "Validation errors",
  "code": "ERR_VALIDATION_FAILED",
  "data": null,
  "errors": {
    "amount": ["The transaction amount is required."]
  }
}
```

## HTTP status codes

| Status | When |
|---|---|
| `400` | The request was understood but rejected. Card declines, gateway failures, invalid tokens and blocked retries all use 400. |
| `401` | The API key is missing or not recognised. |
| `403` | The API key is valid but not allowed to do this. Inactive accounts and partner-only endpoints respond with 403. |
| `404` | The resource does not exist or is not visible to your key. |
| `409` | An active transaction already uses this `reference`, an `Idempotency-Key` collided with an earlier request or a refund was sent too soon after the payment. See the [duplicate protection guide](/guides/duplicate-protection) and [conventions](/api-basics/conventions). |
| `422` | Request validation failed. The `errors` object lists each offending field. |
| `429` | Rate limit exceeded. See [rate limits](/api-basics/rate-limits). |
| `500` | Unexpected server error. Safe to retry with backoff. |

## Request and platform errors

| Code | HTTP status | Meaning | How to handle |
|---|---|---|---|
| `ERR_VALIDATION_FAILED` | 422 | The request body failed validation. | Fix the fields listed in `errors` and resend. |
| `ERR_AUTH_FAILED` | 401 or 403 | 401 when the API key is missing or invalid. 403 when the account is not active or the key is not allowed to use the endpoint. Initiate returns 400 with this code when a partner key sends a `merchant_id` that cannot be resolved. | Check the `Authorization: Bearer` header and the key itself. Contact support if your account was deactivated. |
| `ERR_AUTH_REQUIRED` | 401 | The endpoint requires an authenticated user session. | Applies to dashboard endpoints, not API key integrations. Sign in and retry. |
| `ERR_NO_PERMISSION` | 403 | The authenticated account lacks permission for this operation. | Ask your SoftLemon admin to grant the required permission. |
| `ERR_NOT_FOUND` | 404 | The resource does not exist or your key cannot see it. Partner keys only see merchants linked to them. | Check the id. For partner keys confirm the merchant link with SoftLemon. |
| `ERR_RATE_LIMITED` | 429 | Your key exceeded its request limit. | Wait for the number of seconds in the `Retry-After` header, then retry. See [rate limits](/api-basics/rate-limits). |
| `ERR_DUPLICATE` | 409 | An active transaction already uses this `reference`. | Treat as confirmation the original request went through. Look up `data.transaction_id`. See the [duplicate protection guide](/guides/duplicate-protection). |
| `ERR_IDEMPOTENCY_CONFLICT` | 409 | The `Idempotency-Key` was already used with a different request. | Do not resubmit as is. Generate a fresh key for each new request and reuse a key only for exact retries. See [conventions](/api-basics/conventions). |
| `ERR_IDEMPOTENT_REQUEST_IN_PROGRESS` | 409 | The original request with this `Idempotency-Key` is still processing. | Wait a moment and retry with the same key. The retry returns the stored response once the original finishes. |
| `ERR_REFUND_TOO_EARLY` | 409 | The payment was taken a moment ago and its acquirer does not accept a refund yet. Nothing was created and no refund was sent. | Wait for the number of seconds in the `Retry-After` header, then send the refund again. The same `Idempotency-Key` works. See the [refunds guide](/guides/refunds). |
| `ERR_RISK_REJECTED` | 400 | Risk rules blocked the transaction. It was cancelled and the reference released. | The reference can be reused. Review the rejection with SoftLemon support if it looks wrong. |
| `ERR_DO_NOT_RETRY` | 400 | A previous decline marked these payment details as not retryable. | Do not resubmit the same details. Ask the customer for a different payment method. |
| `ERR_UNEXPECTED` | 500 | An unexpected server error occurred. | Retry with exponential backoff. Contact support if it persists. |

## Card and gateway declines

All decline codes are returned with HTTP 400 from the transaction endpoints. The transaction did not succeed and no funds moved.

The code says what the issuer or the acquirer answered. `ERR_CARD_DO_NOT_HONOR` is returned only when the issuer gave no reason, so handle every code in this table as a declined payment and use the specific ones to tell the customer what to do next.

| Code | Meaning | How to handle |
|---|---|---|
| `ERR_TXN_FAILED` | The transaction failed at the acquirer without a more specific reason. | Inspect `message` for detail. Offer the customer another payment attempt. |
| `ERR_GATEWAY_ERROR` | Unexpected gateway error upstream. | Usually transient. Retry after a short wait with a new `Idempotency-Key`, because a 400 answer is stored against the key and replayed. |
| `ERR_ADAPTER_EXCEPTION` | The payment provider integration raised an unexpected error. | Retry once. Contact support if it repeats. |
| `ERR_ADAPTER_INVALID_AMOUNT` | The amount was rejected as invalid. | Check the amount is positive, within your limits and correctly formatted in major units. |
| `ERR_INVALID_CURRENCY` | The currency was rejected for this transaction. | Check the currency is enabled for your account. |
| `ERR_INVALID_ACCOUNT_NUMBER` | The card number is invalid. | Ask the customer to re-enter the card number. |
| `ERR_INVALID_CARD_TOKEN` | The card token or vault token is not recognised. | Obtain a fresh token or collect full card details again. |
| `ERR_INVALID_TRANSACTION` | The issuer does not allow this kind of transaction on the card, or marked the transaction as invalid. | Ask the customer to contact their bank or use another card. |
| `ERR_EXPIRED_CARD` | The card is expired. | Ask the customer for a different card. |
| `ERR_CARD_EXPIRATION_INVALID` | The expiry date is invalid. | Ask the customer to re-enter the expiry date. |
| `ERR_CARD_NO_ACCOUNT` | The account behind the card is closed or not known to the issuer. | Ask the customer for a different card. |
| `ERR_CARD_DO_NOT_HONOR` | The issuer declined and gave no reason (do not honor). | Ask the customer to contact their bank or use another card. |
| `ERR_CARD_INSUFFICIENT_FUNDS` | Insufficient funds on the card. | Ask the customer to use another card or add funds. |
| `ERR_CARD_LIMIT_EXCEEDED` | The amount is over the card's credit or limit, or the card has reached the number of transactions it allows. | Suggest a smaller amount or another card. |
| `ERR_CARD_FRAUD_SUSPECTED` | The issuer or the acquirer's risk checks suspect fraud or manipulation, or the card is on a block list. | Do not retry. The customer should contact their bank. |
| `ERR_CARD_LOST_OR_STOLEN` | The card is reported lost or stolen, or the issuer asked for it to be kept. | Do not retry. The customer should contact their bank. |
| `ERR_NOT_PERMITTED_CARDHOLDER` | The card or the account is blocked or restricted, by the issuer or by the cardholder. | Ask the customer to contact their bank or use another card. |
| `ERR_CARD_SECURITY_VIOLATION` | The security code (CVV) or the PIN was wrong or missing, or too many wrong attempts were made. | Ask the customer to check the card's security code, or to contact their bank. |
| `ERR_CARD_ISSUER_UNAVAILABLE` | The card issuer is temporarily unavailable. | Retry after several seconds. Spacing retries prevents load on the card network. |
| `ERR_CARD_SYSTEM_ERROR` | Card provider system error. | Usually transient. Retry after a short wait. |
| `ERR_PAYMENT_METHOD_NOT_ENABLED` | The payment method is not enabled for this merchant, or the currency is not enabled for it. | Contact SoftLemon to enable the method on your account. |
| `ERR_PAYMENT_METHOD_NOT_AVAILABLE_IN_COUNTRY` | The payment method is not available for the customer's country (`customer.country_code`). Checked before the provider is called; nothing is created and the `reference` stays free. | Offer a different payment method for that country. See [availability](/guides/accept-an-alternative-payment#availability). |
| `ERR_PROVIDER_REJECTED` | The payment provider refused to open the payment for this customer under its own risk or availability rules, typically because of the customer's country or IP. `message` carries the provider's reason. For payment sessions the session and its transaction are marked failed and the `reference` is released. | Send the real `customer.ip_address` and `customer.country_code`. Do not retry the same data blindly; offer the customer another payment method. |
| `ERR_REFUND_NOT_SUPPORTED` | Refunds are not supported for this payment method. | Settle with the customer through another channel. |
| `ERR_WALLET_NOT_SUPPORTED` | Digital wallet payments are not supported for this payment processor. | Offer a card payment instead. |

The invalid amount code is returned on the wire as `ERR_ADAPTER_INVALID_AMOUNT`. Some older material refers to it as `ERR_INVALID_AMOUNT`. Always match on the wire value.

## 3D Secure errors

All returned with HTTP 400. See the [accept a payment guide](/guides/accept-a-payment) for the full 3D Secure flow.

| Code | Meaning | How to handle |
|---|---|---|
| `ERR_3DS_REQUIRED` | The transaction requires 3D Secure authentication first. | Run `POST /api/v1/3ds/verify` before creating the payment. |
| `ERR_3DS_FAILED` | 3D Secure authentication failed. | Let the customer try again. |
| `ERR_3DS_NOT_ENROLLED` | The card is not enrolled in 3D Secure. | Ask the customer for a different card. |
| `ERR_3DS_TIMEOUT` | The customer did not complete authentication in time. | Start a new verification and let the customer try again. |
| `ERR_3DS_NOT_SUPPORTED` | 3D Secure is not supported for this transaction. | Ask the customer for a different card. |
| `ERR_3DS_TECHNICAL_ERROR` | A technical error occurred during authentication. | Usually transient. Start a new verification. |

## Decline reasons on the transaction

A transaction that failed or was cancelled keeps the reason in `status_reason`. It is returned on the transaction resource, so it reads the same on `GET /api/v1/transactions/{id}/status`, in the dashboard and in the transaction export. It is also in every transaction [webhook event](/guides/webhooks#payload) and on the payment session. It is `null` on a transaction that did not fail.

For a payment the acquirer refused, the reason is the error code you received at the time, in snake case without the `ERR_` prefix. The list grows, so treat a value you do not know as a generic failure.

### Set by SoftLemon before the acquirer is called

| `status_reason` | Meaning | Error code at the time |
|---|---|---|
| `duplicate` | A second attempt on a `reference` that is already in use. See [duplicate protection](/guides/duplicate-protection). | `ERR_DUPLICATE` |
| `risk_rejected` | A risk rule blocked the payment. | `ERR_RISK_REJECTED` |
| `do_not_retry` | The decline cooldown blocked a retry of a declined card with the same amount and currency. | `ERR_DO_NOT_RETRY` |
| `session_expired` | A redirect payment session expired before the provider confirmed the payment. | None. The session expires in the background. |

### Card declines

| `status_reason` | Meaning | Error code at the time |
|---|---|---|
| `card_do_not_honor` | The issuer declined and gave no reason. | `ERR_CARD_DO_NOT_HONOR` |
| `card_insufficient_funds` | Not enough funds on the card. | `ERR_CARD_INSUFFICIENT_FUNDS` |
| `card_limit_exceeded` | Over the card's credit or limit, or over the number of transactions the card allows. | `ERR_CARD_LIMIT_EXCEEDED` |
| `card_fraud_suspected` | The issuer or the acquirer's risk checks suspect fraud or manipulation, or the card is on a block list. | `ERR_CARD_FRAUD_SUSPECTED` |
| `card_lost_or_stolen` | The card is reported lost or stolen. | `ERR_CARD_LOST_OR_STOLEN` |
| `card_security_violation` | Wrong or missing security code (CVV) or PIN, or too many wrong attempts. | `ERR_CARD_SECURITY_VIOLATION` |
| `not_permitted_cardholder` | The card or the account is blocked or restricted. | `ERR_NOT_PERMITTED_CARDHOLDER` |
| `card_no_account` | The account behind the card is closed or not known to the issuer. | `ERR_CARD_NO_ACCOUNT` |
| `expired_card` | The card is expired. | `ERR_EXPIRED_CARD` |
| `card_expiration_invalid` | The expiry date sent does not match the card. | `ERR_CARD_EXPIRATION_INVALID` |
| `invalid_account_number` | The card number is not valid. | `ERR_INVALID_ACCOUNT_NUMBER` |
| `invalid_card_token` | The card token is not recognised. | `ERR_INVALID_CARD_TOKEN` |
| `invalid_transaction` | The issuer does not allow this kind of transaction on the card. | `ERR_INVALID_TRANSACTION` |
| `invalid_amount` | The amount was rejected. | `ERR_ADAPTER_INVALID_AMOUNT` |
| `invalid_currency` | The currency was rejected. | `ERR_INVALID_CURRENCY` |
| `card_issuer_unavailable` | The issuer could not be reached. | `ERR_CARD_ISSUER_UNAVAILABLE` |
| `card_system_error` | A system error at the card provider. | `ERR_CARD_SYSTEM_ERROR` |
| `txn_failed` | The acquirer failed the transaction and gave no more specific reason. | `ERR_TXN_FAILED` |

### 3D Secure

| `status_reason` | Meaning | Error code at the time |
|---|---|---|
| `3ds_required` | The payment was sent without authentication and the issuer requires it. | `ERR_3DS_REQUIRED` |
| `3ds_failed` | 3D Secure authentication failed for this payment. | `ERR_3DS_FAILED` |
| `3ds_not_enrolled` | The card is not enrolled in 3D Secure. | `ERR_3DS_NOT_ENROLLED` |
| `3ds_timeout` | The authentication was not completed in time. | `ERR_3DS_TIMEOUT` |
| `3ds_not_supported` | 3D Secure is not supported for this transaction. | `ERR_3DS_NOT_SUPPORTED` |
| `3ds_technical_error` | A technical error during authentication. | `ERR_3DS_TECHNICAL_ERROR` |

### Alternative payment methods

| `status_reason` | Meaning | Error code at the time |
|---|---|---|
| `provider_rejected` | The provider blocked the payment, when the session was created or afterwards. | `ERR_PROVIDER_REJECTED` when it happens at create, none afterwards |
| `provider_error` | The payment failed on the provider's side after it was created. | None. You receive `transaction.failed`. |
| `provider_declined` | The provider declined the payment. | None. You receive `transaction.failed`. |

The provider's own wording is in `provider_failure_reason` on the payment session and in the webhook event. See [accept an alternative payment](/guides/accept-an-alternative-payment).

### Not a decline of the card

| `status_reason` | Meaning | Error code at the time |
|---|---|---|
| `gateway_error` | The acquirer could not be reached, answered unexpectedly or could not process the request. The card itself was not declined. | `ERR_GATEWAY_ERROR` |
| `adapter_exception` | The connection to the acquirer raised an unexpected error. | `ERR_ADAPTER_EXCEPTION` |
| `validation_failed` | The acquirer rejected a field of the request, for example a card holder name that is too short or too long. | `ERR_VALIDATION_FAILED` |
