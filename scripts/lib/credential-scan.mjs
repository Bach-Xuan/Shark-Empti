// Shared by the release scan and isolated browser checks. Never return matched values.
const signatures = [
  ['incomplete HS256 JWT', /eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9(?!\.[\w-]+\.)/g],
  ['provider key', /sk-[A-Za-z0-9_-]{20,}/g],
  ['Google key', /AIza[A-Za-z0-9_-]{35}/g],
  ['AWS access key', /AKIA[A-Z0-9]{16}/g],
  ['Resend key', /\bre_[a-zA-Z0-9_-]{20,}/g],
  ['private key', /-----BEGIN (?:RSA |EC |ENCRYPTED )?PRIVATE KEY-----/g],
  ['service account', /["']private_key["']\s*:\s*["'][^"']+/g],
  ['browser SDK override', /["']?dangerouslyAllowBrowser["']?\s*:\s*(?:true|!0)\b/g],
  ['Supabase secret', /sb_secret_[\w-]{16,}/g],
];

export function credentialScan(text, publicFirebaseKey = '', secrets = []) {
  const findings = new Set();
  let firebase = 0, tokens = 0;
  for (const [kind, pattern] of signatures) {
    for (const [value] of text.matchAll(pattern)) {
      if (kind === 'Google key' && value === publicFirebaseKey) firebase++;
      else findings.add(kind);
    }
  }
  for (const secret of secrets) {
    if (secret && secret.length >= 12 && text.includes(secret)) findings.add('configured server credential');
  }
  for (const [, header, payload] of text.matchAll(/(eyJ[A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)\.[A-Za-z0-9_-]*/g)) {
    try {
      const claims = JSON.parse(Buffer.from(payload, 'base64url').toString());
      tokens++;
      if (claims.role === 'service_role' || claims.role === 'supabase_admin') findings.add('privileged JWT');
      else if (header === 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9' && claims.role !== 'anon') findings.add('unclassified HS256 JWT');
    } catch { findings.add('unreadable JWT'); }
  }
  return { findings: [...findings], firebase, tokens };
}
