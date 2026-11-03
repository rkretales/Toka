# Guests have no accounts; a Manage Link authorises one Booking or Quote

A restaurant guest books a few times a year and will not keep a password. Guests book and order without signing in. Each Booking and each Quote gets a Manage Link carrying a random 256-bit token; only its SHA-256 hash is stored, it is scoped to that one record, and it expires after the visit or event. Guest Profiles are built by matching normalised email addresses across Bookings, Orders and Catering Events. ASP.NET Core Identity is used for staff Users only.
