/**
 * Zero-dependency AWS SES v2 Raw MIME email sender using Web Crypto SigV4.
 */

const enc = new TextEncoder();

async function sha256Hex(data: string | Uint8Array): Promise<string> {
  const bytes = typeof data === "string" ? enc.encode(data) : data;
  const hash = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function hmacSha256(key: ArrayBuffer | Uint8Array, msg: string): Promise<ArrayBuffer> {
  const cryptoKey = await crypto.subtle.importKey("raw", key as BufferSource, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return crypto.subtle.sign("HMAC", cryptoKey, enc.encode(msg));
}

async function getSigningKey(secretKey: string, dateStamp: string, region: string, service: string): Promise<ArrayBuffer> {
  const kDate = await hmacSha256(enc.encode(`AWS4${secretKey}`), dateStamp);
  const kRegion = await hmacSha256(kDate, region);
  const kService = await hmacSha256(kRegion, service);
  return hmacSha256(kService, "aws4_request");
}

function toBase64Utf8(str: string): string {
  const bytes = enc.encode(str);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

export async function sendEmailViaSes(
  creds: { accessKeyId: string; secretAccessKey: string; region: string },
  msg: { fromEmail: string; fromName: string; toEmail: string; replyTo?: string; subject: string; html: string; text: string },
): Promise<void> {
  const region = creds.region || "ap-southeast-2";
  const host = `email.${region}.amazonaws.com`;
  const path = "/v2/email/outbound-emails";
  const boundary = `ftf_${crypto.randomUUID().replace(/-/g, "")}`;
  const safeFromName = msg.fromName.replace(/["\r\n]/g, "");
  const safeSubject = msg.subject.replace(/[\r\n]/g, " ");

  const rawMime = [
    `From: "${safeFromName}" <${msg.fromEmail}>`,
    `To: ${msg.toEmail}`,
    ...(msg.replyTo ? [`Reply-To: ${msg.replyTo}`] : []),
    `Subject: ${safeSubject}`,
    `MIME-Version: 1.0`,
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    ``,
    `--${boundary}`,
    `Content-Type: text/plain; charset=UTF-8`,
    ``,
    msg.text,
    ``,
    `--${boundary}`,
    `Content-Type: text/html; charset=UTF-8`,
    ``,
    msg.html,
    ``,
    `--${boundary}--`,
  ].join("\r\n");

  const payload = JSON.stringify({
    FromEmailAddress: `"${safeFromName}" <${msg.fromEmail}>`,
    Destination: { ToAddresses: [msg.toEmail] },
    Content: { Raw: { Data: toBase64Utf8(rawMime) } },
  });

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = await sha256Hex(payload);
  const canonicalHeaders = `content-type:application/json\nhost:${host}\nx-amz-date:${amzDate}\n`;
  const signedHeaders = "content-type;host;x-amz-date";
  const canonicalRequest = `POST\n${path}\n\n${canonicalHeaders}\n${signedHeaders}\n${payloadHash}`;
  const credentialScope = `${dateStamp}/${region}/ses/aws4_request`;
  const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${credentialScope}\n${await sha256Hex(canonicalRequest)}`;
  const signingKey = await getSigningKey(creds.secretAccessKey, dateStamp, region, "ses");
  const sigBuf = await hmacSha256(signingKey, stringToSign);
  const signature = Array.from(new Uint8Array(sigBuf), (b) => b.toString(16).padStart(2, "0")).join("");
  const authHeader = `AWS4-HMAC-SHA256 Credential=${creds.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const res = await fetch(`https://${host}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Amz-Date": amzDate,
      Authorization: authHeader,
    },
    body: payload,
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`SES HTTP ${res.status}: ${errText.slice(0, 200)}`);
  }
}
