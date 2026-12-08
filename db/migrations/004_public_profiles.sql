CREATE TABLE professional_profile (
    account_id uuid PRIMARY KEY REFERENCES account(id),
    visible boolean NOT NULL DEFAULT false,
    display_name text NOT NULL DEFAULT '',
    headline text NOT NULL DEFAULT '',
    bio text NOT NULL DEFAULT '',
    skills text NOT NULL DEFAULT '',
    platforms text NOT NULL DEFAULT '',
    accent_color text NOT NULL DEFAULT '#194a79' CHECK (accent_color ~ '^#[a-fA-F0-9]{6}$'),
    public_slug uuid UNIQUE NOT NULL DEFAULT gen_random_uuid()
);
