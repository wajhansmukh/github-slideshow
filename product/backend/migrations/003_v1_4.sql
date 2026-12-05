-- Contract v1.4: parental consent records
ALTER TABLE children ADD COLUMN parental_consent jsonb;
-- Consent given at registration; used as the default for children created without their own record.
ALTER TABLE parents ADD COLUMN parental_consent jsonb;
