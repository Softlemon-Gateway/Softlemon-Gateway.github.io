// Generates the Postman collections from the OpenAPI specs into
// public/collections/, served at /collections/<name>.postman_collection.json.
// Runs before every build and dev start (prebuild and predev in package.json),
// so the collections always match the specs in the commit being built. The
// output is not committed. Run by hand with: npm run postman
//
// The raw conversion does not work as imported, so each collection is fixed
// up afterwards:
// - apiKey is a collection variable and the collection's Bearer token. The
//   partner collection also gets merchantId.
// - merchant_id is dropped from the merchant collection (a merchant key that
//   sends an id other than its own is refused) and points at {{merchantId}}
//   in the partner collection.
// - The requests listed in BODIES send the same body as the guides. The
//   converter merges every optional field into one body, which the API
//   rejects (card, vault_token and wallet together for example).
// - Optional query parameters and headers are listed but switched off, so a
//   list request sent as imported is not filtered down to nothing by the
//   example values.
// - Idempotency-Key is a fresh value on every send when switched on. A fixed
//   key replays the first response for 24 hours.
// - Links to the docs site are absolute, relative ones are dead in Postman.

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { guides } from "./snippets/requests.mjs";

const require = createRequire(import.meta.url);
const converter = require("openapi-to-postmanv2");

const ROOT = new URL("../", import.meta.url).pathname;
const OUT_DIR = `${ROOT}public/collections/`;
const SITE_URL = "https://softlemon-gateway.github.io";

// The ids are fixed so that importing a newer file offers to replace the
// collection a user already has instead of adding a second one.
const SPECS = [
  {
    audience: "merchant",
    input: `${ROOT}specs/merchant/openapi.yaml`,
    output: `${OUT_DIR}softlemon-merchant-api.postman_collection.json`,
    name: "Softlemon Merchant API",
    postmanId: "c5357742-de77-4f42-bde0-18cef5bac336",
  },
  {
    audience: "partner",
    input: `${ROOT}specs/partner/openapi.yaml`,
    output: `${OUT_DIR}softlemon-partner-api.postman_collection.json`,
    name: "Softlemon Partner API",
    postmanId: "a7933d78-fd82-4e84-99b6-ef0deedb3b88",
  },
];

// Request bodies taken from the guide request definitions, keyed by method
// and path as the converter writes them.
const BODIES = {
  "POST /api/v1/3ds/verify": guides["accept-a-payment"]["verify-3ds"].body,
  "POST /api/v1/transactions": guides["accept-a-payment"]["create-sale"].body,
  "POST /api/v1/payment-sessions":
    guides["accept-an-alternative-payment"]["create-session"].body,
  "PUT /api/v1/webhook": guides["set-up-webhooks"]["register-endpoint"].body,
};

// The card in the guides comes back challenge_pending on the sandbox and a
// challenge cannot be completed from Postman. This one is frictionless.
const CARD_NUMBER = "4200000000000026";

const MERCHANT_ID_VARIABLE = "{{merchantId}}";
const MERCHANT_ID_MARKER = "__MERCHANT_ID__";

const VARIABLES = {
  apiKey: {
    key: "apiKey",
    value: "",
    type: "string",
    description:
      "Your Softlemon API key. Sandbox and production keys are different.",
  },
  merchantId: {
    key: "merchantId",
    value: "",
    type: "string",
    description:
      "The id of the linked merchant the request is for. See List Merchants.",
  },
};

const convert = (data) =>
  new Promise((resolve, reject) => {
    converter.convert(
      { type: "string", data },
      {
        folderStrategy: "Tags",
        requestParametersResolution: "Example",
        enableOptionalParameters: false,
      },
      (err, result) => {
        if (err) return reject(err);
        if (!result.result) return reject(new Error(result.reason));
        resolve(result.output[0].data);
      },
    );
  });

// Operations under `paths:` in a spec. The specs are machine written with a
// fixed two space indent, so the path and method keys can be counted by line.
const countOperations = (yaml) => {
  const lines = yaml.split("\n");
  const start = lines.findIndex((line) => /^paths:\s*$/.test(line));
  if (start === -1) return 0;
  let count = 0;
  for (const line of lines.slice(start + 1)) {
    if (/^\S/.test(line)) break;
    if (/^ {4}(get|post|put|patch|delete|head|options):\s*$/.test(line)) count++;
  }
  return count;
};

const eachRequest = (items, fn) => {
  for (const item of items) {
    if (item.item) {
      eachRequest(item.item, fn);
      continue;
    }
    fn(item.request);
    // Saved example responses carry their own copy of the request.
    for (const response of item.response ?? []) {
      if (response.originalRequest) fn(response.originalRequest);
    }
  }
};

const parseJson = (raw) => {
  try {
    const value = JSON.parse(raw);
    return value && typeof value === "object" && !Array.isArray(value)
      ? value
      : null;
  } catch {
    return null;
  }
};

const fixBody = (request, audience) => {
  if (request.body?.mode !== "raw") return;
  const generated = parseJson(request.body.raw);
  if (!generated) return;

  const key = `${request.method} /${(request.url?.path ?? []).join("/")}`;
  const takesMerchantId = "merchant_id" in generated;
  const { merchant_id: _dropped, ...fields } = structuredClone(
    BODIES[key] ?? generated,
  );
  if (fields.card?.number) fields.card.number = CARD_NUMBER;

  const body =
    audience === "partner" && takesMerchantId
      ? { merchant_id: MERCHANT_ID_MARKER, ...fields }
      : fields;

  // The variable goes in unquoted so the API receives a number.
  request.body.raw = JSON.stringify(body, null, 2).replace(
    `"${MERCHANT_ID_MARKER}"`,
    MERCHANT_ID_VARIABLE,
  );
};

const fixMerchantIdParameters = (request, audience) => {
  const url = request.url;
  if (!url || typeof url !== "object") return;

  if (audience === "merchant") {
    if (url.query) url.query = url.query.filter((q) => q.key !== "merchant_id");
    return;
  }
  // The spec lists merchant_id as optional. A partner key always needs it, so
  // it is switched on here.
  for (const parameter of [...(url.query ?? []), ...(url.variable ?? [])]) {
    if (parameter.key !== "merchant_id") continue;
    parameter.value = MERCHANT_ID_VARIABLE;
    parameter.disabled = false;
  }
};

const fixIdempotencyKey = (request) => {
  for (const header of request.header ?? []) {
    if (header.key?.toLowerCase() === "idempotency-key") header.value = "{{$guid}}";
  }
};

// The spec intro tells readers of the site to download this collection.
const dropDownloadSentence = (collection) => {
  const description = collection.info.description;
  if (typeof description?.content !== "string") return;
  description.content = description.content.replace(
    /\n*Prefer exploring in Postman\?[^\n]*\n*/,
    "\n\n",
  );
};

mkdirSync(OUT_DIR, { recursive: true });

for (const spec of SPECS) {
  const yaml = readFileSync(spec.input, "utf8");
  const collection = await convert(yaml);
  const label = spec.output.replace(ROOT, "");

  collection.info.name = spec.name;
  collection.info._postman_id = spec.postmanId;
  dropDownloadSentence(collection);

  collection.auth = {
    type: "bearer",
    bearer: [{ key: "token", value: "{{apiKey}}", type: "string" }],
  };
  collection.variable = [
    ...(collection.variable ?? []).filter((v) => !(v.key in VARIABLES)),
    VARIABLES.apiKey,
    ...(spec.audience === "partner" ? [VARIABLES.merchantId] : []),
  ];

  let requests = 0;
  eachRequest(collection.item, (request) => {
    fixBody(request, spec.audience);
    fixMerchantIdParameters(request, spec.audience);
    fixIdempotencyKey(request);
  });
  const countRequests = (items) => {
    for (const item of items) item.item ? countRequests(item.item) : requests++;
  };
  countRequests(collection.item);

  // A conversion that silently skips operations must not be published.
  const operations = countOperations(yaml);
  if (requests === 0 || requests !== operations) {
    console.error(
      `${label}: ${requests} requests for ${operations} operations in ${spec.input.replace(ROOT, "")}.`,
    );
    process.exit(1);
  }

  const json = JSON.stringify(collection, null, 2).replaceAll(
    "](/",
    `](${SITE_URL}/`,
  );
  writeFileSync(spec.output, json + "\n");
  console.log(`${label} (${requests} requests)`);
}
