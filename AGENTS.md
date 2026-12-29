# Radpa Mobile — Agent Instructions

## Hard boundaries
- Work only in this repository: armanrostami99-pixel/radpa-mobile.
- Never modify, deploy, disconnect, or otherwise change armanrostami99-pixel/radepa, its Render service, database, or website.
- The mobile app consumes the existing API at https://radpa-server.onrender.com/api.
- Do not request or store API secrets. Public API requests do not need credentials.
- Do not trigger cloud EAS builds or paid simulators without explicit user approval. The existing Expo usage budget has zero build and simulator minutes.

## Product behavior
- Persian-first, RTL interface.
- Support LOST, FOUND, and SIGHTED ads.
- Categories: DOG, CAT, BIRD, OTHER; animal type remains free text.
- Each ad supports up to three photos: first image is the card cover; remaining images appear in the detail gallery.
- Approximate location is sufficient; never require a home address.
- The user can choose PHONE, TELEGRAM, or BOTH as contact method.
- Ad owner tokens must be cryptographically random and stored with expo-secure-store, never in plain AsyncStorage or logs.
- Preserve the existing API contract; do not invent backend endpoints or alter server-side behavior.

## API contract
- GET /ads list and filters; GET /ads/:id public details.
- POST /uploads/image multipart field photo, returns imageUrl.
- POST /ads creates an ad and requires ownerToken, imageUrl and imageUrls.
- Owner actions use X-Ad-Owner-Token: GET /ads/:id/manage, PATCH /ads/:id, DELETE /ads/:id, POST /ads/:id/resolve, POST /ads/:id/renew.
- Health endpoint: GET /health.

## Quality
- Run npm run check and npx expo export --platform android after relevant changes.
- Keep app dependencies aligned with the installed Expo SDK using npx expo install.
- Never commit .env, credentials, signing keys, or generated native build artifacts.
