# ProofLedger

Asset and warranty passport management app built with **.NET 8**, **React + Vite (TypeScript)**, and **Supabase** (Auth, PostgreSQL, and Storage).

## Features
- **Authenticated Warranty Ledger:** Create, edit, and delete assets with serial numbers and warranty tracking.
- **Expiry Alerts:** Highlights assets expiring within 60 days (`<60 days`) with countdown badges.
- **Private Receipt Storage:** Uploads receipts to a private Supabase `warranty-docs` bucket protected by Row Level Security (RLS), served via short-lived signed URLs.
- **Public Shareable Passports:** Generates read-only `/passport/:slug` links that display asset details without exposing receipt links or storage paths.

## Tech Stack
- **Backend:** ASP.NET Core (.NET 8) (`backend/`)
- **Frontend:** React, Vite, TypeScript (`frontend/`)
- **Database, Auth & Storage:** Supabase (PostgreSQL, JWT Auth, Storage RLS)

## Local Setup

### 1. Backend
```bash
cd backend
dotnet restore
dotnet run
