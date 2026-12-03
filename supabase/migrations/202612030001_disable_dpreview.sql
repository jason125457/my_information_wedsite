-- DPReview answers HTTP 403 to every request from GitHub Actions (120 of 120
-- ingestion runs since 2026-11-23), while the same feed URL answers 200 from a
-- home connection: it blocks datacenter IPs. AGENTS.md forbids working around
-- anti-bot protections, so the source is switched off. PetaPixel still covers
-- photography news. The row and its stories stay; set is_active back to true
-- if the block is lifted.
-- Idempotent: an update keyed by source id.
update public.sources
set is_active = false
where id = '20000000-0000-4000-8000-000000000702'; -- DPReview
