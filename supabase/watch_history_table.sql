-- Create the watch_history table for storing user watch history and progress
CREATE TABLE IF NOT EXISTS public.watch_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    content_id TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'movie',
    tmdb_id INTEGER,
    title TEXT NOT NULL,
    image TEXT,
    progress NUMERIC NOT NULL DEFAULT 0,
    duration NUMERIC NOT NULL DEFAULT 0,
    season INTEGER,
    episode INTEGER,
    watched_at TIMESTAMPTZ DEFAULT now(),
    UNIQUE(user_id, content_id)
);

-- Enable Row Level Security
ALTER TABLE public.watch_history ENABLE ROW LEVEL SECURITY;

-- Users can insert their own watch history
CREATE POLICY "Users can insert their own watch history"
    ON public.watch_history FOR INSERT
    WITH CHECK (auth.uid() = user_id);

-- Users can view their own watch history
CREATE POLICY "Users can view their own watch history"
    ON public.watch_history FOR SELECT
    USING (auth.uid() = user_id);

-- Users can update their own watch history
CREATE POLICY "Users can update their own watch history"
    ON public.watch_history FOR UPDATE
    USING (auth.uid() = user_id);

-- Users can delete their own watch history
CREATE POLICY "Users can delete their own watch history"
    ON public.watch_history FOR DELETE
    USING (auth.uid() = user_id);

-- Index for faster queries by user
CREATE INDEX IF NOT EXISTS watch_history_user_id_idx ON public.watch_history(user_id);

-- Index for finding specific watch progress
CREATE INDEX IF NOT EXISTS watch_history_user_content_idx ON public.watch_history(user_id, content_id);
