#!/usr/bin/env node

/**
 * The emails Supabase sends for CarmaClouds accounts, in the look of carmaclouds.com.
 *
 *   node scripts/email-templates.js           write supabase/templates/*.html
 *   node scripts/email-templates.js --push    also send subjects and templates to Supabase
 *                                             (needs SUPABASE_ACCESS_TOKEN and SUPABASE_PROJECT_REF in .env)
 *
 * Emails need tables and inline styles; most mail apps ignore style sheets.
 * Words in {{ }} are filled in by Supabase.
 */

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const OUT = path.join(root, 'supabase', 'templates');
const SITE = 'https://carmaclouds.com';
const GREEN = '#16a75a';
const FONT = "'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

const p = (text) => `<p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:#9ca3af">${text}</p>`;
const small = (text) => `<p style="margin:24px 0 0;font-size:14px;line-height:1.6;color:#6b7280">${text}</p>`;
const strong = (text) => `<strong style="color:#e5e7eb">${text}</strong>`;

function button(label) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 0">
  <tr><td bgcolor="${GREEN}" style="border-radius:8px">
    <a href="{{ .ConfirmationURL }}" style="display:inline-block;padding:14px 28px;font-family:${FONT};font-size:16px;font-weight:600;color:#000000;text-decoration:none;border-radius:8px">${label}</a>
  </td></tr>
</table>
<p style="margin:20px 0 0;font-size:13px;line-height:1.5;color:#6b7280">If the button doesn't work, paste this link into your browser:<br><a href="{{ .ConfirmationURL }}" style="color:${GREEN};word-break:break-all">{{ .ConfirmationURL }}</a></p>`;
}

const code = `<p style="margin:8px 0 0;font-family:Consolas,Menlo,monospace;font-size:32px;font-weight:700;letter-spacing:6px;color:${GREEN}">{{ .Token }}</p>`;

const notWho = (what) => small(`If you didn't ${what}, reset your password at <a href="${SITE}/reset-password" style="color:${GREEN}">carmaclouds.com/reset-password</a> right away.`);

/** key: [subject, heading, body] */
const EMAILS = {
  confirmation: ['Confirm your CarmaClouds account', 'Confirm your email',
    p('Click the button to confirm this address for your CarmaClouds account.') + button('Confirm email')
    + small("If you didn't make a CarmaClouds account, you can ignore this email.")],
  recovery: ['Reset your CarmaClouds password', 'Reset your password',
    p('Someone asked to reset the password of your CarmaClouds account. Click the button to choose a new one.') + button('Choose a new password')
    + small("If it wasn't you, ignore this email and your password stays the same. The link works once, for one hour.")],
  magic_link: ['Your CarmaClouds sign-in link', 'Sign in to CarmaClouds',
    p('Click the button to sign in.') + button('Sign in')
    + small("If it wasn't you, you can ignore this email. The link works once, for one hour.")],
  email_change: ['Confirm your new email address', 'Confirm your new email address',
    p(`Click the button to change the email address of your CarmaClouds account from ${strong('{{ .Email }}')} to ${strong('{{ .NewEmail }}')}.`) + button('Confirm the change')
    + small("If you didn't ask for this, ignore this email and nothing changes.")],
  invite: ["You're invited to CarmaClouds", "You're invited",
    p('You have been invited to make a CarmaClouds account. CarmaClouds brings your DiceCloud characters to Roll20, Owlbear Rodeo and Foundry VTT.') + button('Accept the invite')],
  reauthentication: ['Your CarmaClouds code', 'Confirm it is you',
    p('Enter this code in CarmaClouds:') + code
    + small("If you didn't ask for a code, you can ignore this email.")],
  password_changed_notification: ['Your CarmaClouds password was changed', 'Your password was changed',
    p(`The password of the CarmaClouds account ${strong('{{ .Email }}')} was just changed.`) + notWho('change it')],
  email_changed_notification: ['Your CarmaClouds email address was changed', 'Your email address was changed',
    p(`The email address of your CarmaClouds account was changed from ${strong('{{ .OldEmail }}')} to ${strong('{{ .Email }}')}.`) + notWho('change it')],
  phone_changed_notification: ['Your CarmaClouds phone number was changed', 'Your phone number was changed',
    p(`The phone number of the CarmaClouds account ${strong('{{ .Email }}')} was changed from ${strong('{{ .OldPhone }}')} to ${strong('{{ .Phone }}')}.`) + notWho('change it')],
  mfa_factor_enrolled_notification: ['A sign-in method was added to CarmaClouds', 'A sign-in method was added',
    p(`A new sign-in method (${strong('{{ .FactorType }}')}) was added to the CarmaClouds account ${strong('{{ .Email }}')}.`) + notWho('add it')],
  mfa_factor_unenrolled_notification: ['A sign-in method was removed from CarmaClouds', 'A sign-in method was removed',
    p(`A sign-in method (${strong('{{ .FactorType }}')}) was removed from the CarmaClouds account ${strong('{{ .Email }}')}.`) + notWho('remove it')],
  identity_linked_notification: ['An account was linked to CarmaClouds', 'An account was linked',
    p(`A ${strong('{{ .Provider }}')} account was linked to the CarmaClouds account ${strong('{{ .Email }}')}.`) + notWho('link it')],
  identity_unlinked_notification: ['An account was unlinked from CarmaClouds', 'An account was unlinked',
    p(`A ${strong('{{ .Provider }}')} account was unlinked from the CarmaClouds account ${strong('{{ .Email }}')}.`) + notWho('unlink it')],
};

function page(subject, heading, body) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="supported-color-schemes" content="dark">
<title>${subject}</title>
</head>
<body style="margin:0;padding:0;background:#000000">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#000000" style="background:#000000">
<tr><td align="center" style="padding:40px 16px;font-family:${FONT}">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px">
    <tr><td align="center" style="padding-bottom:28px">
      <a href="${SITE}" style="text-decoration:none">
        <img src="${SITE}/carmaclouds-die.png" width="88" height="88" alt="" style="display:block;border:0;margin:0 auto 14px">
        <span style="font-size:32px;font-weight:700;color:#ffffff">CarmaClouds</span>
      </a>
      <div style="margin-top:6px;font-size:15px;color:#9ca3af">DiceCloud characters on Roll20, Owlbear Rodeo and Foundry VTT</div>
    </td></tr>
    <tr><td bgcolor="#0b0d12" style="background:#0b0d12;border:1px solid #1f2937;border-radius:10px;padding:32px">
      <h1 style="margin:0 0 16px;font-size:24px;font-weight:700;color:#ffffff">${heading}</h1>
      ${body}
    </td></tr>
    <tr><td align="center" style="padding-top:24px;font-size:13px;line-height:1.6;color:#6b7280">
      <a href="${SITE}" style="color:${GREEN};text-decoration:none">carmaclouds.com</a> &bull; a free fan project, built by Carmabella<br>
      You got this email because this address was used on CarmaClouds.
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>
`;
}

fs.mkdirSync(OUT, { recursive: true });
const config = {};
for (const [key, [subject, heading, body]] of Object.entries(EMAILS)) {
  const html = page(subject, heading, body);
  fs.writeFileSync(path.join(OUT, `${key}.html`), html);
  config[`mailer_subjects_${key}`] = subject;
  config[`mailer_templates_${key}_content`] = html;
}
console.log(`Wrote ${Object.keys(EMAILS).length} templates to supabase/templates`);

if (process.argv.includes('--push')) {
  const env = Object.fromEntries(fs.readFileSync(path.join(root, '.env'), 'utf8').split(/\r?\n/)
    .map((line) => /^([A-Z_]+)=(.*)$/.exec(line)).filter(Boolean).map((m) => [m[1], m[2].trim()]));
  const url = `https://api.supabase.com/v1/projects/${env.SUPABASE_PROJECT_REF}/config/auth`;
  fetch(url, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${env.SUPABASE_ACCESS_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(config),
  }).then(async (res) => {
    if (!res.ok) throw new Error(`Supabase said ${res.status}: ${await res.text()}`);
    const saved = await res.json();
    const wrong = Object.keys(config).filter((k) => saved[k] !== config[k]);
    if (wrong.length) throw new Error(`Not saved: ${wrong.join(', ')}`);
    console.log('Pushed to Supabase');
  }).catch((err) => { console.error(err.message); process.exit(1); });
}
