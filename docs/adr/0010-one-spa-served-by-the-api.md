# One React app for guests and staff, served by the API in production

The guest site and the staff app are one Vite build with route-level code splitting: guests never download staff code, and staff screens load on the first visit to `/staff`. In production the API serves the built files, so guests, staff and the API share one origin, and staff use Identity cookie authentication with antiforgery protection rather than tokens in browser storage. One Dockerfile builds both. Locally, Aspire runs the Vite dev server, which proxies `/api` and `/hubs` to the API.
