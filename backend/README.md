# BusDekho connected backend

Project: mtvxgtxsosjdyojgerfl. Public browser configuration is in dist/backend.js. No service-role keys are shipped.

Website entry in this export: `dist/website.html`. Sign-in redirects to
`dist/roles.html`, which uses Supabase Auth and PostgREST with RLS. The separate
mobile platform entry (`index.html`) and its source files are not included in
this website export. Legacy sample functions in `dist/app.js` are not
connected payment or ticketing integrations.

Tables: role_grants, profiles, role_requests, buses, trips, locations, favourites, support_tickets. All have RLS. Passenger is the default; driver/owner requests do not grant access. Trusted app_metadata.role=admin is required to approve requests. No public admin signup.

Setup remaining:

- Enable phone authentication and configure an SMS provider in Supabase Auth. Currently phone=false. Do not put SMS credentials in browser files.
- Email signup requires email confirmation. Configure Site URL and redirect allowlist to the published origin in Supabase Auth URL Configuration. Configure SMTP for delivery beyond Supabase's default email restrictions.
- Bootstrap the first admin only after the intended person's verified auth.users account is identified. Set raw_app_meta_data role to admin through a trusted administrative operation. Refresh the session after changes.
- Owners add actual buses, register physical NodeMCU ESP8266 GPS devices in **My fleet** (or admins in **GPS hardware**), and assign each device to a bus. Drivers copy their account ID from Profile; owners assign it to a bus. Only approved drivers can start trips.
- Live tracking supports both physical ESP8266 GPS hardware (via `POST /functions/v1/gps-update` every ~10 seconds) and optional driver foreground browser geolocation fallback, streamed to the Leaflet OpenStreetMap dashboard via Supabase Realtime (`locations`, `trips`, `gps_devices`). See [`hardware/HARDWARE_SETUP.md`](../hardware/HARDWARE_SETUP.md) for wiring and Arduino IDE instructions.
- No payment gateway, ticket booking, refunds or wallet enabled in the connected workspace.

Checks performed: JavaScript syntax; database RLS isolation checks inside a rolled-back transaction; private profile reads and writes, cross-owner writes and self-promotion denied. Browser login rendering checked. SMS delivery and physical-device GPS are not end-to-end verified.

## Google sign-in setup

The button checks live provider configuration. Google OAuth uses an S256 PKCE verifier kept in sessionStorage, a one-time code exchange, and a callback without third-party scripts. Only openid/email/profile scopes are requested. Sign-in and sign-up share the Google button. Existing users can opt into Keep me signed in; this stores the session locally and refreshes expired access tokens. Sign out clears local session data and calls server logout.

In Google Cloud's Web OAuth client:

- JavaScript origin: https://smart-bus-journey.blitheserval2.chatgpt.site
- Authorized redirect URI: https://mtvxgtxsosjdyojgerfl.supabase.co/auth/v1/callback

In Supabase Authentication > Sign In / Providers > Google, enable Google and save its Client ID and Client Secret. Never put the client secret in these static files.

In Supabase Authentication > URL Configuration:

- Site URL: https://smart-bus-journey.blitheserval2.chatgpt.site
- Redirect URLs: https://smart-bus-journey.blitheserval2.chatgpt.site/auth-callback.html and https://smart-bus-journey.blitheserval2.chatgpt.site/roles.html

If the Google consent app is in Testing, add intended testers in Google Auth Platform Audience. Published Sites access is still owner-private and separate from Supabase login.

## Designated first admin

vsadmin@admin.in has no auth account at setup time. Its admin role is reserved by a private SECURITY INVOKER trigger on auth.users; it is assigned only when that exact email has email_confirmed_at set by the Auth service. No password or fabricated verified account was created. Signup normally, verify the email, and sign in. If this inbox is not controlled by the project owner, change the reservation to a controlled email before launch.

Tests: node --test backend/auth.test.cjs. Covers disabled-provider handling, PKCE challenge and code exchange, missing/expired verifier rejection, remembered session and logout. A rolled-back SQL test verified the admin trigger does not promote an unverified email or another verified email. Actual Google consent and email delivery remain unverified until provider setup is completed.
