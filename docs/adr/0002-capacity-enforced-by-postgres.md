# Booking capacity is enforced by PostgreSQL, not by check-then-insert

Two guests can try to take the last Table or Counter seat at the same instant, and an application-level "is it free?" check races. For Tables and Tatami Rooms, a PostgreSQL exclusion constraint (`btree_gist`, `EXCLUDE USING gist (resource_id WITH =, occupied WITH &&)` on a `tstzrange`) makes overlapping assignments impossible; the losing insert fails with SQLSTATE 23P01 and the allocator tries the next free Table or returns 409. For the Counter, capacity is a count rather than an overlap, so a booking locks its Seating row (`SELECT ... FOR UPDATE`) before counting seats. This ties us to PostgreSQL, which we accept; the guarantee is tested with parallel requests against real PostgreSQL in Testcontainers.

## Considered Options

- **Serializable transactions with retry.** Works, but the failure mode is broad and retries are easy to get wrong; the constraint states the rule where the data lives.
- **Optimistic concurrency on a capacity row.** Fine for the Counter, awkward for Tables, where the conflict is a time overlap.
