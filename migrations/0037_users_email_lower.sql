-- An email is one user whatever its case (docs/database.md, "Identity and integrity"): sign-ins (Cloudflare Access and
-- OIDC) and invitations send it in lowercase, and the index below keeps one user per lowercase email.
-- As migrations-postgres/0029_users_email_lower.sql. Safe on existing rows; nothing is merged or deleted:
-- 1. Users whose emails differ only by case: one keeps the email (the one already in lowercase, else the oldest);
--    the others' email gets '#duplicate-<id>' appended, so they stay visible and can be merged by hand. Sign-ins with
--    that email reach the one that kept it.
UPDATE users SET email = email || '#duplicate-' || id
  WHERE EXISTS (
    SELECT 1 FROM users kept
    WHERE kept.id <> users.id
      AND lower(kept.email) = lower(users.email)
      AND (
        (kept.email = lower(kept.email) AND users.email <> lower(users.email))
        OR ((kept.email = lower(kept.email)) = (users.email = lower(users.email))
          AND (kept.created_at < users.created_at OR (kept.created_at = users.created_at AND kept.id < users.id)))
      )
  );
-- 2. Every other email becomes lowercase, as sign-ins now send it.
UPDATE users SET email = lower(email) WHERE email <> lower(email) AND email NOT LIKE '%#duplicate-%';
-- 3. One user per email, whatever its case.
CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower ON users (lower(email));
