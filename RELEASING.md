# Releasing

Publishing is a deliberate act: a pushed `v<version>` tag (or a published
GitHub release, or a manual run of the workflow) starts
`.github/workflows/publish.yml`, which tests the package and publishes it to
npm. The version always comes from `package.json`, and the workflow skips a
version that npm already has.

The package is **`dsh-quota-strip`**. The name `dsh-quota-bar` belongs to
another author's package on npm, so never publish under it: a rename means the
client module id, the injected stylesheet id, the mount key and the repository
all move together.

## One-time setup

1. **Create the repository and push.**

   ```bash
   git remote add origin git@github.com:5alex52/dsh-quota-strip.git
   git push -u origin main
   ```

2. **Claim the name once.** The name is already claimed for this repository:
   `dsh-quota-strip@0.0.0-stage` is the placeholder npm created when the
   trusted publisher was attached, and `latest` moves to the first real version
   the workflow publishes. Trusted publishing still needs an existing package,
   so on a fresh name publish the first version by hand (or with a granular
   token) before configuring the publisher:

   ```bash
   npm login          # account with 2FA
   npm publish --access public
   ```

3. **Configure trusted publishing.** On
   <https://www.npmjs.com/package/dsh-quota-strip> open **Settings →
   Trusted Publisher → GitHub Actions** and set:

   | Field | Value |
   | --- | --- |
   | Organization or user | `5alex52` |
   | Repository | `dsh-quota-strip` |
   | Workflow filename | `publish.yml` |
   | Environment | *(empty)* |

   After this, `.github/workflows/publish.yml` exchanges GitHub's OIDC token for
   a short-lived npm credential (`id-token: write`) and publishes with
   provenance. No long-lived npm token is needed.

4. **Optional fallback.** If the OIDC exchange ever starts failing, keep the
   granular token from step 2 in the `NPM_TOKEN` secret: the workflow falls back
   to it automatically, while a missing secret keeps the trusted-publishing
   path.

## Every release after that

1. Bump `version` in `package.json` and add the section to `CHANGELOG.md`.
2. Commit and tag the same commit; the tag must name the version:

   ```bash
   npm test
   git add -A
   git commit -m "chore: release <version>"
   git tag -a v<version> -m "v<version>"
   git push origin main --tags
   ```

3. Watch the **publish** workflow. It verifies that the tag matches
   `package.json`, runs `npm ci && npm test`, skips the version if it is
   already on npm, and publishes with `--provenance`.
4. Check the result:

   ```bash
   npm view dsh-quota-strip version
   npm view dsh-quota-strip dist-tags
   ```

   and confirm the provenance badge on the npm package page.

A tag that does not match `package.json` fails the workflow before publishing,
so a mistaken tag cannot ship a stale version.

## Local checks before tagging

```bash
npm ci
npm test
npm pack --dry-run     # inspect exactly what npm will upload
```

There is no build step: `lib/` and `client.js` are the published sources, so
what is committed is what ships. `npm pack --dry-run` must list `lib/`,
`client.js`, `cordis.patch.yml`, `icon.svg`, `README.md`, `README.ru.md`,
`CHANGELOG.md`, `LICENSE` and `package.json` — and nothing from `test/` or
`.harness/`.

## GitHub repository presentation

**Description** (GitHub → About):

> Subscription quota strip for the DeepSeek Harness Web UI: the used share, a
> progress bar and the time left in every window for Alibaba Token Plan,
> OpenCode Go and OpenRouter.

**Topics** (GitHub → About → gears; 20 maximum):

`deepseek-harness`, `dsh`, `dsh-plugin`, `dsh-web`, `cordis`,
`cordis-plugin`, `quota`, `quota-strip`, `subscription`, `usage`,
`web-ui`, `footer`, `openrouter`, `opencode`, `alibaba`, `token-plan`,
`nodejs`

## Troubleshooting

| Symptom | Cause / fix |
| --- | --- |
| `E403` "You do not have permission to publish" | The name is owned by another account; publishing under `dsh-quota-bar` is impossible. Use `dsh-quota-strip`. |
| `E404` on the first publish | The package name is free; the workflow needs npm credentials, so publish by hand or with `NPM_TOKEN` once (step 2). |
| `E403` "cannot publish over previously published version" | Bump `version` and tag again; npm never allows overwriting a version. |
| Tag/version mismatch error | The tag does not name the `package.json` version; retag the right commit. |
| OIDC exchange refused | Add the `NPM_TOKEN` secret; the workflow has a token fallback. |
