-- Applied production roster load retained as a versioned no-op.
-- The aggregate/applied precondition was confirmed before source sanitization.
-- This file intentionally performs no production write. Future loads use the
-- ignored private import path documented in the release runbook.
select 1 where false;
