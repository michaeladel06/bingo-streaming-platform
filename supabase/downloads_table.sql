-- Create the downloads table for storing user download records
CREATE TABLE IF NOT EXISTS downloads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    tmdb_id TEXT NOT NULL,
    title TEXT NOT NULL,
    image TEXT,
    type TEXT,
    season INTEGER,
    episode INTEGER,
    quality TEXT,
    file_name TEXT,
    local_file_path TEXT,
    sub_file TEXT,
    sub_file_path TEXT,
    sub_label TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- Enable Row Level Security
ALTER TABLE downloads ENABLE ROW LEVEL SECURITY;

-- Users can insert their own downloads
CREATE POLICY "Users can insert their own downloads"
    ON downloads FOR INSERT
    WITH CHECK (auth.uid() = user_id);

-- Users can view their own downloads
CREATE POLICY "Users can view their own downloads"
    ON downloads FOR SELECT
    USING (auth.uid() = user_id);

-- Users can update their own downloads
CREATE POLICY "Users can update their own downloads"
    ON downloads FOR UPDATE
    USING (auth.uid() = user_id);

-- Users can delete their own downloads
CREATE POLICY "Users can delete their own downloads"
    ON downloads FOR DELETE
    USING (auth.uid() = user_id);

-- Index for faster queries by user
CREATE INDEX IF NOT EXISTS downloads_user_id_idx ON downloads(user_id);

-- Index for finding duplicates
CREATE INDEX IF NOT EXISTS downloads_user_tmdb_idx ON downloads(user_id, tmdb_id);
