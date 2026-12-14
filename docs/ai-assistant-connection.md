# AI assistant connection

Claude and ChatGPT connect to `https://connect.getbuiltmode.com/mcp`. They can
search exercises and save new workout templates. They cannot read workouts or
change existing templates.

## How a user connects

1. The assistant calls `/mcp`, gets a 401, and learns that WorkOS handles sign-in.
2. WorkOS sends the user to our login page with an `external_auth_id`.
3. The user signs in with their BuiltMode account. `completeAiConnection` tells
   WorkOS who they are and returns a `redirectUrl`.
4. WorkOS asks the user to approve access, then gives the assistant a token.
5. The assistant sends that token with every `/mcp` request.

The `redirectUrl` gives access to the account. Never show or log it.

## Where the code lives

- `connect/`: login page, served by Firebase Hosting.
- `firebase.json`: sends `/mcp` and its metadata address to the `mcp` function.
- `functions/src/functions/mcp.ts`: the `mcp` and `completeAiConnection` functions.
- `functions/src/mcp/auth.ts`: checks tokens.
- `functions/src/mcp/server.ts`: the tools assistants can use.
- `functions/src/functions/aiTemplate.ts`: exercise search and template creation.
- `functions/src/services/workosService.ts`: calls to WorkOS.

## Settings

| Setting | Local (WorkOS Staging) | Production |
| --- | --- | --- |
| `AUTHKIT_URL` and `MCP_URL` | `functions/.env.local` | `functions/.env.builtmode-90430` |
| `WORKOS_API_KEY` | `functions/.secret.local` | Firebase secret |
| Resource indicator | `http://localhost:5002/mcp` | `https://connect.getbuiltmode.com/mcp` |
| Login URI | `http://localhost:5002/login` | `https://connect.getbuiltmode.com/login` |

The last two are in the WorkOS dashboard under Connect → Configuration, in the
MCP and Standalone tabs. The resource indicator must match `MCP_URL` exactly.

`functions/.env.local` and `functions/.secret.local` are not in git. Never commit
the API key.

## Testing

With the Auth and Firestore emulators running, run from `functions/`:

```bash
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 GCLOUD_PROJECT=demo-builtmode npx jest mcp aiTemplate
```

Claude and ChatGPT cannot reach localhost, so test those against production.

## Deploying

Deploy the functions before the login page:

```bash
firebase deploy --only functions:mcp,functions:completeAiConnection
```

```bash
firebase deploy --only hosting
```

If `workosService.ts` changes, also deploy `deleteBuiltModeAccount`,
`deleteUnfinishedSignup` and `retryAccountDeletions`.

## Disconnecting and account deletion

Users disconnect in their assistant's settings. Deleting a BuiltMode account
deletes the WorkOS user, so the assistant cannot renew its access. Tokens last
five minutes, and the server rejects tokens for deleted accounts.
