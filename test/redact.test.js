// Redaction rules: each sensitive pattern is removed (and reported by type), and ordinary
// engineering text survives untouched.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRedactor } from '../src/domain/redact.js';

const redact = createRedactor({ emails: true, domains: ['corp.example'] });

const removed = [
  ['code', 'run ```\nkubectl delete ns prod\n``` later'],
  ['code', 'use `rm -rf /tmp/x` here'],
  ['private-key', '-----BEGIN RSA PRIVATE KEY-----\nMIIEpAIBAAKCAQEA\n-----END RSA PRIVATE KEY-----'],
  ['url-credentials', 'clone https://bob:s3cret@git.example.com/repo.git'],
  ['auth-header', 'header Bearer abcdefghijklmnopqrstuvwxyz0123'],
  ['auth-header', 'Basic YWxhZGRpbjpvcGVuc2VzYW1l'],
  ['jwt', 'token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N'],
  ['token', 'key AKIAIOSFODNN7EXAMPLE leaked'],
  ['token', 'ghp_' + 'a'.repeat(36)],
  ['secret-assignment', 'set password=hunter2 now'],
  ['secret-assignment', 'api_key: "abc123"'],
  ['email', 'ask jane.doe@bank.example'],
  ['ip', 'server 10.20.30.40 is down'],
  ['ip', 'subnet 192.168.0.0/24'],
  ['ip', 'v6 fe80::1ff:fe23:4567:890a here'],
  ['ip', 'full 2001:0db8:85a3:0000:0000:8a2e:0370:7334'],
  ['internal-host', 'db01.prod.corp.example is slow'],
  ['secret', 'hash 9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08'],
];

for (const [type, input] of removed) {
  test(`redacts ${type}: ${input.slice(0, 30).replace(/\n/g, ' ')}`, () => {
    const { text, fired } = redact(input);
    assert.ok(fired.includes(type), `expected ${type}, got ${fired.join(',')} → ${text}`);
    assert.match(text, /\[(code|key|url|credential|token|secret|email|ip|host) removed\]|\[removed\]/);
  });
}

const kept = [
  'Refactor retry logic for billing webhooks',
  'Upgrade PAN-OS to 11.2.3 in the lab',
  'Meeting at 10:30 about the add-oauth2-login-for-payment-service-backend rollout',
  'std::vector and repo:branch handles are fine',
  'Spike: evaluate OVN-Kubernetes egress IP failover',
];

for (const input of kept) {
  test(`keeps ordinary text: ${input}`, () => {
    const { text, fired } = redact(input);
    assert.deepEqual(fired, []);
    assert.equal(text, input);
  });
}

test('email redaction can be turned off', () => {
  const noEmail = createRedactor({ emails: false });
  assert.deepEqual(noEmail('ask jane@bank.example').fired, []);
});
