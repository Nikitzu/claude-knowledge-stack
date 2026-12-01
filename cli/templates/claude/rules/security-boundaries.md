# Security Boundaries

> **Scope**: Security-sensitive work. The model already knows the standard practices (parameterized queries, output encoding, hashing, secure cookies); this file holds only the user's own decisions.
> **Priority**: Always apply.

## Ask First

Before proceeding with any of these, confirm the approach with the user:

- New authentication or authorization flows
- Storing or processing PII (names, emails, phone numbers, locations)
- Adding new third-party integrations or SDKs
- Changing CORS configuration
- Adding file upload endpoints
- Modifying rate limiting or permission grants
- Adding new API keys or secrets to configuration

## Never Do

- Commit secrets, tokens, or credentials to git
- Log PII or authentication tokens
- Use dynamic code execution or raw HTML injection without explicit approval
- Store auth tokens in localStorage (use httpOnly cookies)

Run the project's package-manager audit (`pnpm audit`, `npm audit`, `yarn audit`) when adding a dependency.
