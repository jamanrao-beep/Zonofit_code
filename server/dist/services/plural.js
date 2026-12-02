"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getPluralConfig = getPluralConfig;
exports.isPluralConfigured = isPluralConfigured;
exports.getPluralAccessToken = getPluralAccessToken;
exports.buildPineAddress = buildPineAddress;
exports.buildPluralOrderPayload = buildPluralOrderPayload;
exports.createPluralOrder = createPluralOrder;
exports.challengeUrlForAmount = challengeUrlForAmount;
exports.readPluralUpiChallenge = readPluralUpiChallenge;
exports.createPluralUpiIntent = createPluralUpiIntent;
exports.verifyPluralWebhookSignature = verifyPluralWebhookSignature;
exports.verifyPluralReturnSignature = verifyPluralReturnSignature;
exports.readPluralOrder = readPluralOrder;
exports.getPluralOrderStatus = getPluralOrderStatus;
exports.confirmPluralPayment = confirmPluralPayment;
const crypto_1 = __importDefault(require("crypto"));
const errorHandler_1 = require("../middleware/errorHandler");
let cachedToken = null;
function getPluralConfig() {
    const clientId = process.env.PLURAL_CLIENT_ID?.trim();
    const clientSecret = process.env.PLURAL_CLIENT_SECRET?.trim();
    const merchantId = process.env.PLURAL_MERCHANT_ID?.trim();
    const webhookSecret = process.env.PLURAL_WEBHOOK_SECRET?.trim();
    const env = (process.env.PLURAL_ENV || "production").toLowerCase().trim();
    if (!clientId || !clientSecret || clientId.length < 5 || clientSecret.length < 5) {
        return null;
    }
    const isUat = env === "uat" || env === "sandbox" || env === "test";
    const baseUrl = isUat
        ? "https://pluraluat.v2.pinepg.in"
        : "https://api.pluralpay.in";
    return {
        clientId,
        clientSecret,
        merchantId,
        webhookSecret,
        baseUrl,
        isUat,
    };
}
function isPluralConfigured() {
    return getPluralConfig() !== null;
}
function requestHeaders(token) {
    const headers = {
        accept: "application/json",
        "Request-Timestamp": new Date().toISOString(),
        "Request-ID": crypto_1.default.randomUUID(),
    };
    if (token)
        headers.Authorization = `Bearer ${token}`;
    return headers;
}
function safeGatewayError(text) {
    return text
        .replace(/client_secret"\s*:\s*"[^"]*"/gi, 'client_secret":"[redacted]"')
        .slice(0, 300);
}
async function requestToken(config) {
    const res = await fetch(`${config.baseUrl}/api/auth/v1/token`, {
        method: "POST",
        headers: {
            ...requestHeaders(),
            "content-type": "application/json",
        },
        body: JSON.stringify({
            client_id: config.clientId,
            client_secret: config.clientSecret,
            grant_type: "client_credentials",
        }),
    });
    if (!res.ok) {
        const errorText = await res.text();
        console.error("[Plural] Auth token request failed:", res.status, safeGatewayError(errorText));
        throw (0, errorHandler_1.createError)("Pine Labs authentication failed.", 502, "PluralAuthFailed");
    }
    const data = await res.json();
    if (!data.access_token) {
        throw (0, errorHandler_1.createError)("Pine Labs did not return an access token.", 502, "PluralAuthFailed");
    }
    const ttlMs = (data.expires_in || 3600) * 1000;
    cachedToken = {
        token: data.access_token,
        expiresAt: Date.now() + ttlMs,
        clientId: config.clientId,
    };
    return data.access_token;
}
/**
 * Bearer token for Pine Labs. Cached until shortly before it expires.
 */
async function getPluralAccessToken() {
    const config = getPluralConfig();
    if (!config) {
        throw (0, errorHandler_1.createError)("Plural payment gateway is not configured.", 503, "PluralNotConfigured");
    }
    const now = Date.now();
    if (cachedToken &&
        cachedToken.clientId === config.clientId &&
        cachedToken.expiresAt > now + 60_000) {
        return cachedToken.token;
    }
    return requestToken(config);
}
const PINE_LABS_INDIAN_STATES = [
    "Andhra Pradesh",
    "Arunachal Pradesh",
    "Assam",
    "Bihar",
    "Chhattisgarh",
    "Goa",
    "Gujarat",
    "Haryana",
    "Himachal Pradesh",
    "Jharkhand",
    "Karnataka",
    "Kerala",
    "Madhya Pradesh",
    "Maharashtra",
    "Manipur",
    "Meghalaya",
    "Mizoram",
    "Nagaland",
    "Odisha",
    "Punjab",
    "Rajasthan",
    "Sikkim",
    "Tamil Nadu",
    "Telangana",
    "Tripura",
    "Uttar Pradesh",
    "Uttarakhand",
    "West Bengal",
    "Delhi",
    "Chandigarh",
    "Puducherry",
];
function normalizeIndianState(state, city) {
    if (state && state.trim()) {
        const s = state.trim().toLowerCase();
        for (const official of PINE_LABS_INDIAN_STATES) {
            if (official.toLowerCase() === s)
                return official;
        }
        for (const official of PINE_LABS_INDIAN_STATES) {
            if (s.includes(official.toLowerCase()) || official.toLowerCase().includes(s))
                return official;
        }
    }
    if (city && city.trim()) {
        const c = city.trim().toLowerCase();
        if (c.includes("patna") || c.includes("bihta") || c.includes("gaya") || c.includes("muzaffarpur"))
            return "Bihar";
        if (c.includes("udaipur") || c.includes("banswara") || c.includes("jaipur") || c.includes("jodhpur") || c.includes("kota") || c.includes("ajmer") || c.includes("bhilwara"))
            return "Rajasthan";
        if (c.includes("bangalore") || c.includes("bengaluru") || c.includes("mysore"))
            return "Karnataka";
        if (c.includes("delhi") || c.includes("new delhi"))
            return "Delhi";
        if (c.includes("mumbai") || c.includes("pune") || c.includes("nagpur") || c.includes("thane"))
            return "Maharashtra";
        if (c.includes("hyderabad") || c.includes("secunderabad"))
            return "Telangana";
        if (c.includes("chennai") || c.includes("coimbatore"))
            return "Tamil Nadu";
        if (c.includes("kolkata") || c.includes("howrah"))
            return "West Bengal";
        if (c.includes("ahmedabad") || c.includes("surat") || c.includes("vadodara"))
            return "Gujarat";
        if (c.includes("chandigarh"))
            return "Chandigarh";
        if (c.includes("lucknow") || c.includes("noida") || c.includes("ghaziabad") || c.includes("kanpur"))
            return "Uttar Pradesh";
        if (c.includes("gurugram") || c.includes("gurgaon") || c.includes("faridabad"))
            return "Haryana";
        if (c.includes("indore") || c.includes("bhopal"))
            return "Madhya Pradesh";
        if (c.includes("kochi") || c.includes("thiruvananthapuram"))
            return "Kerala";
    }
    return "Rajasthan";
}
function normalizePincode(pincode, city) {
    const digits = (pincode || "").replace(/\D/g, "");
    if (digits.length === 6)
        return digits;
    if (city && city.trim()) {
        const c = city.trim().toLowerCase();
        if (c.includes("patna") || c.includes("bihta"))
            return "800001";
        if (c.includes("udaipur"))
            return "313001";
        if (c.includes("jaipur"))
            return "302001";
        if (c.includes("bangalore") || c.includes("bengaluru"))
            return "560001";
        if (c.includes("delhi"))
            return "110001";
        if (c.includes("mumbai"))
            return "400001";
        if (c.includes("pune"))
            return "411001";
        if (c.includes("hyderabad"))
            return "500001";
        if (c.includes("banswara"))
            return "327001";
    }
    return "313001";
}
function buildPineAddress(params, category) {
    const rawAddress = params.customerAddress?.trim().slice(0, 100) || "";
    const rawCity = params.customerCity?.trim().slice(0, 50) || "";
    const fullName = (params.customerName || "ZonoFit Member").trim().slice(0, 80) || "ZonoFit Member";
    const city = rawCity || "Udaipur";
    const state = normalizeIndianState(params.customerState, city);
    const pincode = normalizePincode(params.customerPincode, city);
    // Pine Labs Infinity Checkout disables "Continue to Pay" when address fields are missing or too short.
    // ZonoFit sells digital credits/memberships, so always supply complete valid billing/shipping metadata.
    let address1 = rawAddress;
    if (address1.length < 10) {
        address1 = address1
            ? `${address1}, ${city}, ${state}`.slice(0, 100)
            : `ZonoFit Member Access, ${city}`.slice(0, 100);
    }
    const address2 = `${city}, ${state}`.slice(0, 100);
    return {
        full_name: fullName,
        address1,
        address2,
        address3: "",
        city,
        state,
        pincode,
        country: "INDIA",
        address_type: "Home",
        address_category: category,
    };
}
function splitName(name) {
    const parts = (name || "").trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0)
        return { first: "Member", last: "ZonoFit" };
    if (parts.length === 1)
        return { first: parts[0].slice(0, 40), last: "Member" };
    return { first: parts[0].slice(0, 40), last: parts.slice(1).join(" ").slice(0, 40) };
}
function customerPayload(params) {
    const { first, last } = splitName(params.customerName);
    const email = params.customerEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(params.customerEmail)
        ? params.customerEmail
        : "member@zonofit.com";
    const digits = (params.customerPhone || "").replace(/\D/g, "");
    const billing = buildPineAddress(params, "billing");
    const shipping = buildPineAddress(params, "shipping");
    const customer = {
        email_id: email,
        first_name: first,
        last_name: last,
        customer_id: params.userId.slice(0, 50),
        billing_address: billing,
        shipping_address: shipping,
    };
    if (digits.length >= 10) {
        customer.mobile_number = digits.slice(-10);
        customer.country_code = "91";
    }
    return customer;
}
function buildPluralOrderPayload(params, callbackUrl, failureUrl) {
    const billingAddr = buildPineAddress(params, "billing");
    const shippingAddr = buildPineAddress(params, "shipping");
    return {
        merchant_order_reference: params.merchantReference,
        order_amount: {
            value: params.amountPaise,
            currency: "INR",
        },
        integration_mode: "REDIRECT",
        pre_auth: false,
        allowed_payment_methods: ["CARD", "UPI", "NETBANKING", "WALLET"],
        notes: "ZonoFit",
        callback_url: callbackUrl,
        failure_callback_url: failureUrl,
        purchase_details: {
            customer: customerPayload(params),
            billing_address: billingAddr,
            shipping_address: shippingAddr,
        },
    };
}
/**
 * Creates a hosted-checkout order and returns the Pine Labs redirect URL.
 * Credits are not granted here.
 */
async function createPluralOrder(params) {
    const config = getPluralConfig();
    if (!config) {
        throw (0, errorHandler_1.createError)("Plural payment gateway is not configured.", 503, "PluralNotConfigured");
    }
    if (!Number.isInteger(params.amountPaise) || params.amountPaise < 100) {
        throw (0, errorHandler_1.createError)("Pine Labs requires a payment of at least ₹1.", 400, "AmountTooSmall");
    }
    const publicApiUrl = (process.env.PUBLIC_API_URL || "https://api.zonofit.com").replace(/\/$/, "");
    const callbackUrl = params.callbackUrl || `${publicApiUrl}/api/payments/plural/callback`;
    const failureUrl = params.failureUrl || callbackUrl;
    const payload = buildPluralOrderPayload(params, callbackUrl, failureUrl);
    const send = async (token) => fetch(`${config.baseUrl}/api/checkout/v1/orders`, {
        method: "POST",
        headers: {
            ...requestHeaders(token),
            "content-type": "application/json",
        },
        body: JSON.stringify(payload),
    });
    let token = await getPluralAccessToken();
    let res = await send(token);
    if (res.status === 401) {
        cachedToken = null;
        token = await requestToken(config);
        res = await send(token);
    }
    if (!res.ok) {
        const errorText = await res.text();
        console.error("[Plural] Create order failed:", res.status, safeGatewayError(errorText));
        throw (0, errorHandler_1.createError)("Pine Labs could not start checkout.", 502, "PluralOrderFailed");
    }
    const data = await res.json();
    if (typeof data.response_code === "number" && data.response_code !== 200) {
        throw (0, errorHandler_1.createError)("Pine Labs could not start checkout.", 502, "PluralOrderFailed");
    }
    const orderId = data.order_id || data.data?.order_id;
    const redirectUrl = data.redirect_url || data.data?.redirect_url;
    if (!orderId || !redirectUrl) {
        console.error("[Plural] Checkout response was missing order_id or redirect_url.");
        throw (0, errorHandler_1.createError)("Pine Labs did not provide a checkout link.", 502, "PluralRedirectMissing");
    }
    return {
        orderId,
        redirectUrl,
        amountPaise: params.amountPaise,
        currency: "INR",
        merchantReference: params.merchantReference,
    };
}
function rupeesQueryToPaise(amount) {
    if (!/^\d+(\.\d{1,2})?$/.test(amount))
        return null;
    const [whole, fraction = ""] = amount.split(".");
    const paise = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
    return Number.isInteger(paise) && paise > 0 ? paise : null;
}
function challengeQuery(url) {
    const match = url.match(/^upi:\/\/pay\?([^#\s]+)$/i);
    if (!match || url.length > 2000)
        return null;
    return new URLSearchParams(match[1]);
}
/**
 * A Pine Labs UPI INTENT link. The amount in `am` is rupees and must match the order.
 * The query string is kept as Pine Labs sent it.
 */
function challengeUrlForAmount(url, amountPaise) {
    if (!Number.isInteger(amountPaise) || amountPaise < 100)
        return null;
    const query = challengeQuery(url);
    if (!query)
        return null;
    const payee = query.get("pa");
    const amount = query.get("am");
    if (!payee || !amount)
        return null;
    if (rupeesQueryToPaise(amount) !== amountPaise)
        return null;
    return url;
}
function reportedPaise(payload) {
    const amounts = [];
    const collect = (value) => {
        if (!value || typeof value !== "object")
            return;
        const amount = value;
        if (typeof amount.currency === "string" && amount.currency.toUpperCase() !== "INR")
            return;
        const paise = readPaise(amount.value);
        if (paise != null)
            amounts.push(paise);
    };
    collect(payload.order_amount);
    const payments = Array.isArray(payload.payments) ? payload.payments : [];
    for (const payment of payments) {
        if (payment && typeof payment === "object") {
            collect(payment.payment_amount);
        }
    }
    if (amounts.length === 0)
        return null;
    if (!amounts.every((value) => value === amounts[0]))
        return -1;
    return amounts[0];
}
/**
 * Reads `challenge_url` from a Create Payment response and checks the amount.
 */
function readPluralUpiChallenge(payload, amountPaise) {
    if (!payload || typeof payload !== "object")
        return null;
    const root = payload;
    const data = root.data && typeof root.data === "object" ? root.data : root;
    const url = typeof data.challenge_url === "string" ? data.challenge_url : "";
    const matched = challengeUrlForAmount(url, amountPaise);
    if (!matched)
        return null;
    const reported = reportedPaise(data);
    if (reported === -1 || (reported != null && reported !== amountPaise))
        return null;
    return matched;
}
/**
 * Asks Pine Labs for a UPI app link for an existing order.
 * A missing link does not grant credits.
 */
async function createPluralUpiIntent(orderId, amountPaise) {
    const config = getPluralConfig();
    if (!config || !/^[A-Za-z0-9_-]{1,80}$/.test(orderId))
        return { url: null, blockRetry: false };
    if (!Number.isInteger(amountPaise) || amountPaise < 100)
        return { url: null, blockRetry: false };
    const payload = {
        payments: [
            {
                merchant_payment_reference: crypto_1.default.randomUUID(),
                payment_method: "UPI",
                payment_amount: {
                    value: amountPaise,
                    currency: "INR",
                },
                payment_option: {
                    upi_details: {
                        txn_mode: "INTENT",
                    },
                },
            },
        ],
    };
    const send = async (token) => fetch(`${config.baseUrl}/api/pay/v1/orders/${encodeURIComponent(orderId)}/payments`, {
        method: "POST",
        headers: {
            ...requestHeaders(token),
            "content-type": "application/json",
        },
        body: JSON.stringify(payload),
    });
    try {
        let token = await getPluralAccessToken();
        let res = await send(token);
        if (res.status === 401) {
            cachedToken = null;
            token = await requestToken(config);
            res = await send(token);
        }
        const bodyText = await res.text();
        if (!res.ok) {
            console.error("[Plural] UPI intent failed:", res.status, safeGatewayError(bodyText));
            return { url: null, blockRetry: false };
        }
        let body = null;
        try {
            body = JSON.parse(bodyText);
        }
        catch {
            console.error("[Plural] UPI intent response was not JSON.");
            return { url: null, blockRetry: true };
        }
        const challengeUrl = readPluralUpiChallenge(body, amountPaise);
        if (!challengeUrl) {
            console.error("[Plural] UPI intent response had no payable link for this amount.");
            return { url: null, blockRetry: true };
        }
        return { url: challengeUrl, blockRetry: false };
    }
    catch (err) {
        const message = err instanceof Error ? err.message : "error";
        console.error("[Plural] UPI intent failed:", message);
        return { url: null, blockRetry: false };
    }
}
function headerValue(headers, name) {
    const value = headers[name];
    if (Array.isArray(value))
        return value[0] || "";
    return typeof value === "string" ? value : "";
}
function webhookKeyBytes(secret) {
    if (secret.startsWith("whsec_")) {
        const decoded = Buffer.from(secret.slice(6), "base64");
        return decoded.length > 0 ? decoded : null;
    }
    // Pine Labs base64-encodes the dashboard secret and then decodes it again.
    // The HMAC key is the secret's raw UTF-8 bytes.
    return Buffer.from(secret, "utf8");
}
/**
 * Standard Webhooks signature: HMAC-SHA256 over webhook-id.timestamp.rawBody.
 * The header is a space-separated list of `v1,<base64>` values.
 */
function verifyPluralWebhookSignature(rawBody, headers) {
    const secret = process.env.PLURAL_WEBHOOK_SECRET?.trim() || process.env.PLURAL_CLIENT_SECRET?.trim();
    if (!secret || secret.length < 5)
        return false;
    const id = headerValue(headers, "webhook-id");
    const timestamp = headerValue(headers, "webhook-timestamp");
    const signature = headerValue(headers, "webhook-signature");
    if (!id || !/^[0-9]+$/.test(timestamp) || !signature)
        return false;
    const key = webhookKeyBytes(secret);
    if (!key)
        return false;
    const body = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody);
    const message = Buffer.concat([Buffer.from(`${id}.${timestamp}.`, "utf8"), body]);
    const expected = crypto_1.default.createHmac("sha256", key).update(message).digest();
    const candidates = signature.split(/\s+/).filter((part) => part.startsWith("v1,"));
    return candidates.some((part) => {
        const received = Buffer.from(part.slice(3), "base64");
        if (received.length !== expected.length)
            return false;
        return crypto_1.default.timingSafeEqual(received, expected);
    });
}
function hmacHex(key, message) {
    return crypto_1.default.createHmac("sha256", key).update(message, "utf8").digest("hex");
}
/**
 * Return-URL signature. Pine Labs signs the sorted key=value pairs.
 * Their sample hex-decodes the secret; the written steps use the secret itself.
 * Either match is accepted. The caller still confirms the order with Get Order.
 */
function verifyPluralReturnSignature(fields, signature) {
    const secret = process.env.PLURAL_CLIENT_SECRET?.trim() || process.env.PLURAL_WEBHOOK_SECRET?.trim();
    if (!secret || secret.length < 5 || !signature)
        return false;
    const payload = Object.keys(fields)
        .filter((key) => key !== "signature" && fields[key] !== "")
        .sort()
        .map((key) => `${key}=${fields[key]}`)
        .join("&");
    if (!payload)
        return false;
    const actual = signature.trim().toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(actual))
        return false;
    const keys = [Buffer.from(secret, "utf8")];
    if (/^[0-9a-fA-F]+$/.test(secret) && secret.length % 2 === 0) {
        keys.push(Buffer.from(secret, "hex"));
    }
    const actualBuf = Buffer.from(actual, "hex");
    return keys.some((key) => {
        const expected = Buffer.from(hmacHex(key, payload), "hex");
        return expected.length === actualBuf.length && crypto_1.default.timingSafeEqual(actualBuf, expected);
    });
}
function readPaise(value) {
    if (typeof value === "number" && Number.isInteger(value) && value > 0)
        return value;
    if (typeof value === "string" && /^\d+$/.test(value)) {
        const parsed = Number(value);
        if (Number.isInteger(parsed) && parsed > 0)
            return parsed;
    }
    return null;
}
/**
 * Reads an order from a Get Order body (`{ data }`) or a webhook `data` object.
 */
function readPluralOrder(payload) {
    if (!payload || typeof payload !== "object")
        return null;
    const root = payload;
    const source = root.data && typeof root.data === "object" ? root.data : root;
    const orderId = typeof source.order_id === "string" ? source.order_id : "";
    const status = typeof source.status === "string" ? source.status.toUpperCase() : "";
    if (!orderId || !status)
        return null;
    const amount = source.order_amount && typeof source.order_amount === "object"
        ? source.order_amount
        : undefined;
    const payments = Array.isArray(source.payments) ? source.payments : [];
    const paidPayment = payments.find((item) => {
        if (!item || typeof item !== "object")
            return false;
        return String(item.status || "").toUpperCase() === "PROCESSED";
    });
    const firstPayment = payments[0];
    const paymentId = typeof paidPayment?.id === "string"
        ? paidPayment.id
        : typeof firstPayment?.id === "string"
            ? firstPayment.id
            : null;
    return {
        orderId,
        merchantReference: typeof source.merchant_order_reference === "string" ? source.merchant_order_reference : null,
        merchantId: typeof source.merchant_id === "string" ? source.merchant_id : null,
        status,
        amountPaise: readPaise(amount?.value),
        currency: typeof amount?.currency === "string" ? amount.currency.toUpperCase() : "INR",
        paymentId,
    };
}
/**
 * Fetches the Pine Labs order. Status lives under data.status.
 */
async function getPluralOrderStatus(orderId) {
    const config = getPluralConfig();
    if (!config)
        throw (0, errorHandler_1.createError)("Plural payment gateway is not configured.", 503, "PluralNotConfigured");
    const send = async (token) => fetch(`${config.baseUrl}/api/pay/v1/orders/${encodeURIComponent(orderId)}`, {
        method: "GET",
        headers: requestHeaders(token),
    });
    let token = await getPluralAccessToken();
    let res = await send(token);
    if (res.status === 401) {
        cachedToken = null;
        token = await requestToken(config);
        res = await send(token);
    }
    if (!res.ok) {
        const errorText = await res.text();
        console.error("[Plural] Order lookup failed:", res.status, safeGatewayError(errorText));
        throw (0, errorHandler_1.createError)("Pine Labs could not confirm this order.", res.status === 404 ? 404 : 502, "PluralStatusFailed");
    }
    return res.json();
}
/**
 * A paid hosted checkout with pre_auth false is status PROCESSED.
 * AUTHORIZED is not captured and does not grant credits.
 */
async function confirmPluralPayment(orderId) {
    const snapshot = readPluralOrder(await getPluralOrderStatus(orderId));
    if (!snapshot || snapshot.status !== "PROCESSED")
        return null;
    if (snapshot.currency !== "INR" || snapshot.amountPaise == null)
        return null;
    return {
        orderId: snapshot.orderId,
        merchantReference: snapshot.merchantReference,
        paymentId: snapshot.paymentId || `plural_${snapshot.orderId}`,
        amountPaise: snapshot.amountPaise,
    };
}
//# sourceMappingURL=plural.js.map