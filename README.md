# Malla Reddy (MR) Deemed to be University — Exam Portal

GitHub: [saivenkatesh985/exam-portal](https://github.com/saivenkatesh985/exam-portal) · Deploy: Vercel

## Setup

```bash
npm install
npx prisma validate
npx prisma db push
npx prisma generate
npm run db:seed
npm run dev
```

Open `http://localhost:3000`.

## Environment Variables

| Variable | Description |
| --- | --- |
| `DATABASE_URL` | `file:./dev.db` (local SQLite) or PostgreSQL URL (set provider to `postgresql` in `prisma/schema.prisma` for Vercel) |
| `JWT_SECRET` | 32+ random characters (required in production) |
| `ADMIN_ACCESS_CODE` | Server-only master key for Primary Admin temporary passwords (default `S@051227`) |

## Logins

| Role | Identifier | Password |
| --- | --- | --- |
| Primary Admin | `admin@mrdu.edu.in` | `Admin@123` |
| Co-Admin | `sai@mrdu.edu.in` | set by Primary Admin |
| Faculty | Faculty ID or `<facultyId>@mrdu.edu.in` | temporary password from import / Admin |
| Students | Roll No or `<rollNo>@mrdu.edu.in` | temporary password in `prisma/mrdu-students.tsv` |

First login with a temporary password redirects to `/change-password`.

## Checks

```bash
npm run typecheck
npm test
npm run build
```

## Deploy (Vercel)

Set `DATABASE_URL`, `JWT_SECRET`, `ADMIN_ACCESS_CODE` in Vercel; build command `prisma generate && next build` (`vercel.json`). Run `npx prisma db push` against production Postgres before first login.
