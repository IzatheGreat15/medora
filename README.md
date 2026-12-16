This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

## Test evidence pilot

The pilot covers public-booking cases S1.1.1:T2 (function), T7 (frontend),
and T1 (E2E). Run:

```bash
pnpm test:evidence:vitest
pnpm test:evidence:e2e
pnpm exec playwright show-report test-evidence-pilot/playwright-report
```

The Vitest JSON report is in `test-evidence-pilot/vitest/results.json`. The
Playwright HTML report includes a screenshot after each of T1's four
documented steps. These local, git-ignored reports are replaced on rerun.
Use only an isolated test Supabase instance: the E2E case requires
`E2E_TEST_DATABASE=1`, `E2E_SUPABASE_URL`, and
`E2E_SUPABASE_SERVICE_ROLE_KEY`; otherwise the database-backed case is
skipped. Screenshots may contain test data and should not be shared publicly.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
# medora
