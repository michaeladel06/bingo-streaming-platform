-- Create active_devices table for tracking unique installations
CREATE TABLE IF NOT EXISTS public.active_devices (
    device_id UUID PRIMARY KEY,
    last_seen TIMESTAMPTZ DEFAULT now(),
    platform TEXT,
    app_version TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- Enable Row Level Security
ALTER TABLE public.active_devices ENABLE ROW LEVEL SECURITY;

-- Allow anyone (even non-logged-in users) to log their device
-- This is necessary as logDevice() runs before auth session is confirmed
CREATE POLICY "Allow anonymous upsert" 
ON public.active_devices 
FOR ALL 
TO anon, authenticated 
USING (true) 
WITH CHECK (true);

-- Grant access to the API
GRANT ALL ON public.active_devices TO anon;
GRANT ALL ON public.active_devices TO authenticated;
GRANT ALL ON public.active_devices TO service_role;
