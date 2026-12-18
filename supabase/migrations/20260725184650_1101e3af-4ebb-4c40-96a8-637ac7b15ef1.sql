INSERT INTO public.invited_guests (email, full_name_en, gender)
VALUES ('test.outlook@example.com', 'Test Outlook', 'male'), ('test.gmail@example.com', 'Test Gmail', 'male')
ON CONFLICT (email) DO NOTHING;
