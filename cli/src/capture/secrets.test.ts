import { describe, expect, it } from 'vitest';
import { looksSecret } from './secrets.js';

describe('looksSecret', () => {
  it.each([
    ['an OpenAI-style key', 'use sk-proj-abcdefghijklmnopqrstuvwx for the bench'],
    ['a GitHub token', 'token ghp_abcdefghijklmnopqrstuvwxyz0123 works'],
    ['a Slack token', 'xoxb-1234567890-abcdefghij'],
    ['an AWS access key', 'AKIAABCDEFGHIJKLMNOP is the deploy key'],
    ['a JWT', 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N'],
    ['a private key', '-----BEGIN OPENSSH PRIVATE KEY-----'],
    ['a password assignment', 'set password=hunter22 on staging'],
    ['an api key assignment', 'api_key: abcd1234efgh'],
    ['a long hex run', 'value 0123456789abcdef0123456789abcdef here'],
    ['a long base64 run', 'blob QWxhZGRpbjpvcGVuIHNlc2FtZTEyMzQ1Njc4OQ== here'],
    ['an env assignment', 'TYPESAFE_API_KEY=live123456 in .env'],
  ])('flags %s', (_name, text) => {
    expect(looksSecret(text)).toBe(true);
  });

  it.each([
    'Use a waiting area outside the vault, because notes are proposed first',
    'Recall stays a Bash call; no MCP tool schemas in shell hosts',
    'Intel Macs are not supported: onnxruntime 1.24 dropped x86_64 wheels',
  ])('passes plain text: %s', (text) => {
    expect(looksSecret(text)).toBe(false);
  });
});
