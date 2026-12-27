# Site Visit Tracking & Access Management System (EthioSiteTrack)

All-mobile enterprise field-operations and access-governance system built as a Turborepo + **pnpm** workspaces monorepo.

## Architecture

- **Single Mobile Client (`apps/mobile`)**: Expo React Native (TypeScript) delivering Employee, Office Officer, Admin, and Super Admin workflows. There is no website, browser dashboard, or `apps/admin-web`.
- **REST API (`apps/backend`)**: NestJS (TypeScript) + MySQL + Prisma, deployed independently via Node.js (`apps/backend/dist/main.js`) or Docker (`apps/backend/Dockerfile`).
- **Shared Packages (`packages/*`)**:
  - `@repo/shared-types`: Platform-safe types, constants, Addis Ababa sub-cities, and source-controlled `PERMISSION_CATALOG`.
  - `@repo/validation`: Platform-safe Zod schemas, Ethiopian E.164 (`+251`) phone normalization, and `Africa/Addis_Ababa` (`EAT`) formatters.
  - `@repo/api-client`: Platform-safe typed HTTP client with refresh-token rotation.
  - `@repo/eslint-config` & `@repo/typescript-config`: Shared lint and TypeScript presets.

## Local Setup (pnpm)

```bash
pnpm install
```

### 1. Start MySQL & Configure Backend

```bash
docker compose up -d mysql
cp apps/backend/.env.example apps/backend/.env
pnpm --filter backend prisma:generate
pnpm --filter backend prisma:migrate:deploy
pnpm --filter backend prisma:seed
pnpm --filter backend dev
```

Swagger API documentation is available in development at `http://localhost:3000/api/docs`.

### 2. Start Mobile App (Expo)

```bash
cp apps/mobile/.env.example apps/mobile/.env
pnpm --filter mobile start
```

## Verification Commands

```bash
pnpm build
pnpm lint
pnpm typecheck
pnpm test
```

## Independent Deployment

- **Backend**: Build from monorepo root (`docker build -f apps/backend/Dockerfile -t ethiositetrack-backend .`). Run `pnpm --filter backend prisma:migrate:deploy` as a controlled release step before rolling out new instances.
- **Mobile**: Build and submit independently using Expo EAS (`apps/mobile/eas.json`).
