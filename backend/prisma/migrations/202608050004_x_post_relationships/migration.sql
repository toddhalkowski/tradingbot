ALTER TABLE x_narrative_posts
  ADD COLUMN IF NOT EXISTS post_type text NOT NULL DEFAULT 'ORIGINAL',
  ADD COLUMN IF NOT EXISTS conversation_id text,
  ADD COLUMN IF NOT EXISTS replied_to_account_id text,
  ADD COLUMN IF NOT EXISTS quoted_account_id text,
  ADD COLUMN IF NOT EXISTS mentioned_account_ids text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS mentioned_usernames text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS referenced_post_ids text[] NOT NULL DEFAULT '{}';

ALTER TABLE x_narrative_posts
  DROP CONSTRAINT IF EXISTS x_narrative_posts_post_type_check;
ALTER TABLE x_narrative_posts
  ADD CONSTRAINT x_narrative_posts_post_type_check
  CHECK (post_type IN ('ORIGINAL', 'REPLY', 'QUOTE', 'RETWEET'));

CREATE INDEX IF NOT EXISTS x_narrative_posts_post_type_idx ON x_narrative_posts(post_type);
CREATE INDEX IF NOT EXISTS x_narrative_posts_conversation_id_idx ON x_narrative_posts(conversation_id);
